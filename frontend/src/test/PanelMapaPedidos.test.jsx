import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const leafletMock = vi.hoisted(() => {
  const contenedor = document.createElement("div");
  const mapa = {
    setView: vi.fn(() => mapa),
    on: vi.fn(() => mapa),
    remove: vi.fn(),
    invalidateSize: vi.fn(),
    fitBounds: vi.fn(),
    getContainer: vi.fn(() => contenedor),
  };
  const capa = {
    addTo: vi.fn(() => capa),
    clearLayers: vi.fn(),
  };
  const marcadores = [];
  return {
    mapa,
    capa,
    marcadores,
    contenedor,
    click: null,
  };
});

const apiMock = vi.hoisted(() => ({
  actualizarPedido: vi.fn(),
  actualizarUbicacionCamion: vi.fn(),
  listarCamiones: vi.fn(),
  listarPedidos: vi.fn(),
}));

vi.mock("leaflet", () => ({
  default: {
    map: vi.fn(() => leafletMock.mapa),
    tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
    layerGroup: vi.fn(() => leafletMock.capa),
    marker: vi.fn(() => {
      const marcador = {
        bindPopup: vi.fn(function bindPopup(html) { marcador.popup = html; return marcador; }),
        addTo: vi.fn(() => marcador),
        popup: "",
      };
      leafletMock.marcadores.push(marcador);
      return marcador;
    }),
    divIcon: vi.fn((opciones) => opciones),
  },
}));

vi.mock("../api", () => apiMock);

import PanelMapaPedidos from "../components/PanelMapaPedidos";

const PEDIDO = {
  id: 1,
  pedido_id: "JG-000001",
  cliente_nombre: "Ana Pérez",
  direccion: "Av. Siempre Viva 123",
  telefono: "+56 9 1234 5678",
  categoria: { id: 1, nombre: "11 KG" },
  cantidad: 2,
  fecha: "2026-12-10",
  estado: "PENDIENTE",
  latitud: null,
  longitud: null,
  ubicacion_confirmada: false,
  observaciones: "Entregar en la tarde",
};

const CAMION = {
  id: 4,
  patente: "ABCD12",
  estado: "OPERATIVO",
  estado_display: "Operativo",
  motivo: "",
  observaciones: "",
  latitud: null,
  longitud: null,
  ubicacion_confirmada: false,
  activo: true,
};

describe("PanelMapaPedidos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leafletMock.marcadores.length = 0;
    leafletMock.click = null;
    leafletMock.mapa.on.mockImplementation((evento, handler) => {
      if (evento === "click") leafletMock.click = handler;
      return leafletMock.mapa;
    });
    leafletMock.mapa.setView.mockReturnValue(leafletMock.mapa);
    leafletMock.capa.addTo.mockReturnValue(leafletMock.capa);
    apiMock.listarPedidos.mockResolvedValue({ results: [PEDIDO] });
    apiMock.listarCamiones.mockResolvedValue({ results: [CAMION] });
    apiMock.actualizarPedido.mockResolvedValue({});
    apiMock.actualizarUbicacionCamion.mockResolvedValue({});
  });

  it("muestra los datos reales del pedido, incluido el nombre del cliente", async () => {
    render(<PanelMapaPedidos />);

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("JG-000001")).toBeInTheDocument();
    expect(screen.getByText(/11 KG x 2/)).toBeInTheDocument();
    expect(screen.getByText(/Av\. Siempre Viva 123/)).toBeInTheDocument();
    expect(screen.getByText("ABCD12")).toBeInTheDocument();
  });

  it("filtra pedidos y camiones por texto y por ubicación", async () => {
    render(<PanelMapaPedidos />);
    await screen.findByText("Ana Pérez");

    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "ABCD" } });
    expect(screen.queryByText("Ana Pérez")).not.toBeInTheDocument();
    expect(screen.getByText("ABCD12")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Ubicación"), { target: { value: "ubicados" } });
    expect(screen.queryByText("Ana Pérez")).not.toBeInTheDocument();
    expect(screen.queryByText("ABCD12")).not.toBeInTheDocument();
    expect(screen.getAllByText("Sin coincidencias").length).toBeGreaterThan(0);
  });

  it("guarda un pedido ubicado con coordenadas válidas sin repetir el guardado", async () => {
    render(<PanelMapaPedidos />);
    await screen.findByText("Ana Pérez");

    fireEvent.click(screen.getByRole("button", { name: "Marcar ubicación" }));
    expect(leafletMock.click).toBeTypeOf("function");

    let guardando;
    await act(async () => {
      leafletMock.click({ latlng: { lat: -33.45, lng: -70.66 } });
      leafletMock.click({ latlng: { lat: -33.46, lng: -70.67 } });
    });
    // La segunda llamada ocurre mientras la primera sigue guardando.
    guardando = apiMock.actualizarPedido;

    expect(guardando).toHaveBeenCalledTimes(1);
    expect(guardando).toHaveBeenCalledWith(1, {
      latitud: -33.45,
      longitud: -70.66,
      ubicacion_confirmada: true,
    });
    await screen.findByText("Ubicación guardada correctamente.");
  });

  it("permite quitar una ubicación ya confirmada", async () => {
    apiMock.listarPedidos.mockResolvedValue({
      results: [{ ...PEDIDO, latitud: "-33.450000", longitud: "-70.660000", ubicacion_confirmada: true }],
    });
    render(<PanelMapaPedidos />);
    await screen.findByText("Ana Pérez");

    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));

    await waitFor(() => expect(apiMock.actualizarPedido).toHaveBeenCalledWith(1, {
      latitud: null,
      longitud: null,
      ubicacion_confirmada: false,
    }));
    await screen.findByText("Ubicación eliminada.");
  });

  it("ubica camiones mediante el endpoint específico", async () => {
    render(<PanelMapaPedidos />);
    await screen.findByText("ABCD12");

    fireEvent.click(screen.getByRole("button", { name: "Ubicar" }));
    await act(async () => { await leafletMock.click({ latlng: { lat: -33.4, lng: -70.6 } }); });

    expect(apiMock.actualizarUbicacionCamion).toHaveBeenCalledWith(4, {
      latitud: -33.4,
      longitud: -70.6,
      ubicacion_confirmada: true,
    });
  });
});
