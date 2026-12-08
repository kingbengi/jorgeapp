import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const apiMock = vi.hoisted(() => ({
  listarPedidos: vi.fn(),
  obtenerCategorias: vi.fn(),
  crearPedido: vi.fn(),
  actualizarPedido: vi.fn(),
}));

vi.mock("../api", () => apiMock);

import PanelPedidos from "../components/PanelPedidos";

const PEDIDO = {
  id: 1,
  pedido_id: "JG-000001",
  numero_pedido: "JG-000001",
  nombre: "Ana Pérez",
  cliente_nombre: "Ana Pérez",
  direccion: "Av. Siempre Viva 123",
  telefono: "+56 9 1234 5678",
  correo: "ana@example.cl",
  comuna: "Ñuñoa",
  medio_pago: "transferencia",
  producto: "11 KG",
  categoria: { id: 2, nombre: "11 KG" },
  cantidad: 2,
  total: 12000,
  repartidor: "",
  fecha: "2026-12-10",
  observaciones: "Entregar en la tarde",
  estado: "RECIBIDO",
  origen: "chatfuel",
  canal: "whatsapp",
  creado_en: "2026-12-08T12:00:00-03:00",
  actualizado_en: "2026-12-08T12:00:00-03:00",
  formatos: [],
};

describe("PanelPedidos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMock.listarPedidos.mockResolvedValue({ results: [PEDIDO] });
    apiMock.obtenerCategorias.mockResolvedValue([{ id: 2, nombre: "11 KG" }]);
    apiMock.crearPedido.mockResolvedValue({ id: 2, pedido_id: "JG-000002" });
    apiMock.actualizarPedido.mockResolvedValue({ ...PEDIDO, estado: "CONFIRMADO" });
  });

  it("muestra datos reales, abre el detalle y permite filtrar pedidos", async () => {
    render(<PanelPedidos />);

    expect(await screen.findByText("JG-000001")).toBeInTheDocument();
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("Av. Siempre Viva 123")).toBeInTheDocument();
    expect(screen.getAllByText("11 KG").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Recibido").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Ver" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Entregar en la tarde")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "no existe" } });
    expect(screen.queryByText("JG-000001")).not.toBeInTheDocument();
    expect(screen.getByText("Sin resultados")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByText("JG-000001")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "CANCELADO" } });
    expect(screen.queryByText("JG-000001")).not.toBeInTheDocument();
  });

  it("registra un pedido con los nombres de campo que espera la API", async () => {
    render(<PanelPedidos />);
    await screen.findByText("JG-000001");

    const formulario = screen.getByRole("button", { name: "Registrar pedido" }).closest("form");
    const enFormulario = within(formulario);

    fireEvent.change(enFormulario.getByLabelText("Cliente"), { target: { value: "María González" } });
    fireEvent.change(enFormulario.getByLabelText("Dirección"), { target: { value: "Calle Falsa 456" } });
    fireEvent.change(enFormulario.getByLabelText("Teléfono"), { target: { value: "+56987654321" } });
    fireEvent.change(enFormulario.getByLabelText("Comuna"), { target: { value: "Providencia" } });
    fireEvent.change(enFormulario.getByLabelText("Medio de pago"), { target: { value: "efectivo" } });
    fireEvent.change(enFormulario.getByLabelText("Formato / producto"), { target: { value: "5 kg" } });
    fireEvent.change(enFormulario.getByLabelText("Categoría"), { target: { value: "2" } });
    fireEvent.change(enFormulario.getByLabelText("Cantidad"), { target: { value: "3" } });
    fireEvent.change(enFormulario.getByLabelText("Fecha"), { target: { value: "2026-12-12" } });
    fireEvent.change(enFormulario.getByLabelText("Total"), { target: { value: "15000" } });
    fireEvent.change(enFormulario.getByLabelText("Repartidor"), { target: { value: "Ramón" } });
    fireEvent.change(enFormulario.getByLabelText("Observaciones"), { target: { value: "Llamar antes de llegar" } });

    fireEvent.click(enFormulario.getByRole("button", { name: "Registrar pedido" }));

    await waitFor(() => {
      expect(apiMock.crearPedido).toHaveBeenCalledWith({
        nombre: "María González",
        telefono: "+56987654321",
        direccion: "Calle Falsa 456",
        comuna: "Providencia",
        medio_pago: "efectivo",
        producto: "5 kg",
        cantidad: 3,
        fecha: "2026-12-12",
        observaciones: "Llamar antes de llegar",
        total: 15000,
        repartidor: "Ramón",
        categoria_id: 2,
      });
    });
    expect(await screen.findByText("Pedido registrado correctamente.")).toBeInTheDocument();
  });

  it("actualiza el avance, permite asignar repartidor y editar", async () => {
    render(<PanelPedidos />);
    await screen.findByText("JG-000001");

    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(apiMock.actualizarPedido).toHaveBeenCalledWith(1, { estado: "CONFIRMADO" }));

    vi.mocked(apiMock.actualizarPedido).mockClear();
    vi.spyOn(window, "prompt").mockReturnValue("Ramón");
    fireEvent.click(screen.getByRole("button", { name: "Asignar repartidor" }));
    await waitFor(() => expect(apiMock.actualizarPedido).toHaveBeenCalledWith(1, { repartidor: "Ramón" }));

    vi.mocked(apiMock.actualizarPedido).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    const edicion = screen.getByRole("dialog");
    const enEdicion = within(edicion);
    fireEvent.change(enEdicion.getByLabelText("Cliente"), { target: { value: "Ana Editada" } });
    fireEvent.click(enEdicion.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(apiMock.actualizarPedido).toHaveBeenCalledWith(1, expect.objectContaining({ nombre: "Ana Editada" })));
  });

  it("permite cancelar sin borrar y no oculta errores", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    apiMock.actualizarPedido.mockRejectedValueOnce(new Error("No se pudo actualizar"));
    render(<PanelPedidos />);
    await screen.findByText("JG-000001");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo actualizar");
    expect(apiMock.actualizarPedido).toHaveBeenCalledWith(1, { estado: "CANCELADO" });
  });
});
