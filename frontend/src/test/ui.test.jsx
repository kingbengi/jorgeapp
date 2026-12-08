import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("../api", () => ({
  obtenerCategorias: vi.fn().mockResolvedValue([
    { slug: "5KG", nombre: "5 KG" },
    { slug: "11KG", nombre: "11 KG" },
  ]),
  registrarMovimiento: vi.fn().mockResolvedValue({ id: 1 }),
  registrarJornadaRapida: vi.fn().mockResolvedValue({ resumen: {} }),
  cerrarJornada: vi.fn().mockResolvedValue({ id: 1 }),
  listarConteos: vi.fn().mockResolvedValue({ results: [] }),
  obtenerResumenSalidasCamiones: vi.fn().mockResolvedValue({
    fecha: "2026-11-27", total_general: 6,
    camiones: [{ camion_id: 1, patente: "ABC123", estado: "OPERATIVO", estado_display: "Operativo", total: 6, salidas: 2, categorias: { "5KG": 4, "11KG": 2 } }],
  }),
  listarCamiones: vi.fn().mockResolvedValue({
    results: [{ id: 1, patente: "ABC123", estado: "OPERATIVO", estado_display: "Operativo", activo: true }],
  }),
  crearCamion: vi.fn().mockResolvedValue({ id: 1, patente: "ABC123" }),
  agregarSalidaCamion: vi.fn().mockResolvedValue({ id: 1 }),
  eliminarSalidaCamion: vi.fn().mockResolvedValue({ eliminado: true }),
  registrarConteo: vi.fn().mockResolvedValue({ id: 1, total: 20 }),
  actualizarConteo: vi.fn().mockResolvedValue({ id: 1, total: 20 }),
  obtenerInventarioDelDia: vi.fn().mockResolvedValue({
    inventario: { final: 3, final_lleno: 2, final_vacio: 1, salidas: 2 },
  }),
  listarMovimientos: vi.fn().mockResolvedValue({
    results: [
      { id: 1, tipo: "VENTA", categoria_nombre: "5 KG", cantidad: 2, usuario_email: "gustavo.bodega@jorgegas.cl", validado: false },
    ],
  }),
  API_ORIGIN: "http://localhost:8000",
  actualizarMiPerfil: vi.fn().mockResolvedValue({}),
  historialCargos: vi.fn().mockResolvedValue([]),
  misCertificados: vi.fn().mockResolvedValue([]),
  elegibilidad: vi.fn().mockResolvedValue({}),
  registrarAsistencia: vi.fn().mockResolvedValue({}),
  listarUsuariosAsistencia: vi.fn().mockResolvedValue([]),
  listarPersonalAsistencia: vi.fn().mockResolvedValue([]),
  agregarPersonalAsistencia: vi.fn().mockResolvedValue({}),
  quitarPersonalAsistencia: vi.fn().mockResolvedValue({}),
  obtenerAsistenciaPersonalDia: vi.fn().mockResolvedValue({ personal: [], resumen: {} }),
  registrarAsistenciaPersonal: vi.fn().mockResolvedValue({}),
  historialAsistenciaPersonal: vi.fn().mockResolvedValue([]),
}));

import AppShell from "../components/AppShell";
import MovimientoModal from "../components/MovimientoModal";
import CerrarJornadaModal from "../components/CerrarJornadaModal";
import PanelBodega from "../panels/Bodega";
import PanelConteoBodega from "../panels/ConteoBodega";
import PanelPerfil from "../panels/Perfil";
import PanelInicioSimple from "../panels/InicioSimple";
import PanelFlota from "../panels/Flota";
import {
  actualizarMiPerfil,
  listarCamiones,
  listarConteos,
  listarUsuariosAsistencia,
  obtenerAsistenciaPersonalDia,
  registrarAsistenciaPersonal,
  registrarConteo,
} from "../api";
import { modulosPara, esAdmin, esGustavo } from "../game/config";

const detalle = {
  fecha: "2026-11-27",
  estado: "ABIERTA",
  categorias: [
    { categoria: "5KG", nombre: "5 KG", final: 3, final_lleno: 2, final_vacio: 1, entradas: 3, salidas: 0, mermas: 0 },
  ],
  saldos: { "5KG": { LLENO: 2, VACIO: 1, TOTAL: 3 } },
};

describe("navegación y permisos visuales", () => {
  it("muestra máximo cinco accesos en la barra inferior", () => {
    render(
      <AppShell
        usuario={{ nombre: "jorgedavid", roles: ["BODEGUERO"] }}
        perfil={{ nivel: 1, monedas_gas_coin: 0 }}
        pestana="dashboard"
        onNavegar={() => {}}
        onLogout={() => {}}
      />
    );
    const movil = screen.getByRole("navigation", { name: "Navegación móvil" });
    const accesos = within(movil)
      .getAllByRole("button")
      .filter((boton) => boton.getAttribute("aria-label") !== "Ver todas las pestañas");
    expect(accesos.length).toBeLessThanOrEqual(5);
  });

  it("oculta el centro de control a usuarios sin rol administrador", () => {
    const operario = { nombre: "jorgedavid", roles: ["BODEGUERO"] };
    expect(esAdmin(operario)).toBe(false);
    expect(modulosPara(operario).some((m) => m.id === "admin")).toBe(false);

    render(
      <AppShell
        usuario={operario}
        perfil={{ nivel: 1 }}
        pestana="dashboard"
        onNavegar={() => {}}
        onLogout={() => {}}
      />
    );
    expect(screen.queryByText("Administrar")).not.toBeInTheDocument();
  });

  it("muestra Vehículos en la vista simple de Gustavo", () => {
    const gustavo = { nombre: "Gustavo Pérez", roles: ["BODEGUERO"], es_gustavo: true };
    expect(esGustavo(gustavo)).toBe(true);
    render(
      <AppShell
        usuario={gustavo}
        perfil={{ nivel: 4 }}
        pestana="dashboard"
        onNavegar={() => {}}
        onLogout={() => {}}
      />
    );
    const sidebar = screen.getByRole("complementary", { name: "Navegación principal" });
    expect(within(sidebar).getByRole("button", { name: /Vehículos/i })).toBeInTheDocument();
    const movil = screen.getByRole("navigation", { name: "Navegación móvil" });
    expect(within(movil).getByRole("button", { name: /Vehículos/i })).toBeInTheDocument();
  });

  it("muestra el perfil de juego arriba a la izquierda y la marca en el pie", () => {
    render(
      <AppShell
        usuario={{ nombre: "Gustavo Pérez", roles: ["BODEGUERO"] }}
        perfil={{ nivel: 4, rango: "Especialista", xp: 120, monedas_gas_coin: 8, progreso_nivel: { progreso: 60 } }}
        pestana="dashboard"
        onNavegar={() => {}}
        onLogout={() => {}}
      />
    );
    const sidebar = screen.getByRole("complementary", { name: "Navegación principal" });
    expect(within(sidebar).getByRole("button", { name: /Abrir perfil de Gustavo Pérez/i })).toBeInTheDocument();
    expect(within(sidebar).getByText(/Nv 4/)).toBeInTheDocument();
    expect(within(sidebar).getAllByText("Especialista").length).toBeGreaterThan(0);
    expect(within(sidebar).getAllByText("JORGEGAS")).toHaveLength(1);
  });

  it("muestra el centro de control al administrador", () => {
    const admin = { nombre: "jorgedavid", roles: ["ADMINISTRADOR"], is_superuser: true };
    expect(esAdmin(admin)).toBe(true);
    expect(modulosPara(admin).some((m) => m.id === "admin")).toBe(true);
    render(
      <AppShell
        usuario={admin}
        perfil={{ nivel: 3 }}
        pestana="dashboard"
        onNavegar={() => {}}
        onLogout={() => {}}
      />
    );
    expect(screen.getAllByText("Administrar").length).toBeGreaterThan(0);
  });
});

describe("asistente de movimientos", () => {
  beforeEach(() => vi.clearAllMocks());

  it("bloquea el guardado cuando la operación dejaría saldo negativo", async () => {
    render(
      <MovimientoModal
        tipo="VENTA"
        fecha="2026-11-27"
        detalle={detalle}
        onClose={() => {}}
        onMovimientoRegistrado={() => {}}
      />
    );

    await waitFor(() => expect(screen.getByRole("combobox", { name: /Categoría de cilindro/i })).toBeInTheDocument());
    fireEvent.change(screen.getByRole("combobox", { name: /Categoría de cilindro/i }), { target: { value: "5KG" } });
    fireEvent.change(screen.getByLabelText(/Cantidad entregada/i), { target: { value: "3" } });

    expect(screen.getByRole("button", { name: /Guardar movimiento/i })).toBeDisabled();
    expect(screen.getByText(/No se permiten saldos negativos/i)).toBeInTheDocument();
  });
});

describe("UX de bodega", () => {
  const operaciones = [
    { valor: "COMPRA", etiqueta: "Compra" },
    { valor: "VENTA", etiqueta: "Venta" },
    { valor: "MERMA", etiqueta: "Merma" },
    { valor: "DEVOLUCION", etiqueta: "Devolución" },
    { valor: "INTERCAMBIO", etiqueta: "Intercambio" },
    { valor: "CANJE", etiqueta: "Canje proveedor" },
  ];
  const movs = [
    { id: 1, tipo: "COMPRA", categoria_nombre: "5 KG", cantidad: 2, estado: "LLENO", usuario_email: "a@x.cl", validado: false },
    { id: 2, tipo: "VENTA", categoria_nombre: "5 KG", cantidad: 1, estado: "LLENO", usuario_email: "b@x.cl", validado: true },
  ];

  const renderBodega = () => render(
    <PanelBodega
      fecha="2026-11-27"
      onFecha={() => {}}
      detalle={detalle}
      filtroTipo=""
      onFiltroTipo={() => {}}
      movimientos={movs}
      categorias={[]}
      ajustes={[]}
      operaciones={operaciones}
      cargando={false}
      error={null}
      onModal={() => {}}
      onValidar={() => {}}
      onSolicitarAjuste={() => {}}
      usuario={{ nombre: "jorgedavid", roles: ["ADMINISTRADOR"], is_superuser: true }}
    />
  );

  it("abre el inventario inicial con los saldos actuales desde la fórmula", () => {
    renderBodega();
    fireEvent.click(screen.getByRole("button", { name: /\+ Inventario inicial/i }));
    expect(screen.getByText(/Agregar inventario inicial/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Inicial de 5 KG/i)).toHaveValue(2);
    expect(screen.queryByLabelText(/Compras de 5 KG/i)).not.toBeInTheDocument();
  });

  it("abre el formulario único desde el botón Agregar inventario", () => {
    renderBodega();
    fireEvent.click(screen.getByRole("button", { name: /Agregar inventario/i }));
    expect(screen.getByText(/Agregar inventario de la jornada/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Inicial de 5 KG/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Compras de 5 KG/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Ventas de 5 KG/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Mermas de 5 KG/i)).toBeInTheDocument();
  });

  it("muestra la fórmula inicial + compras − ventas − mermas = total", () => {
    renderBodega();
    expect(screen.getByText(/Inicial \+ Compras − Ventas − Mermas = Total/i)).toBeInTheDocument();
    expect(screen.getByText("Total final")).toBeInTheDocument();
  });

  it("agrupa las operaciones secundarias", () => {
    renderBodega();
    expect(screen.getByRole("button", { name: /Compra/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Devolución/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Más operaciones/i }));
    expect(screen.getByRole("button", { name: /Devolución/i })).toBeInTheDocument();
  });

  it("permite alternar entre tarjetas y tabla", () => {
    renderBodega();
    fireEvent.click(screen.getByRole("button", { name: /tabla/i }));
    expect(screen.getAllByRole("columnheader", { name: "Categoría" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /tarjetas/i }));
    expect(screen.getByText(/Stock bajo|Saldo estable/)).toBeInTheDocument();
  });

  it("filtra el historial a pendientes", () => {
    renderBodega();
    expect(screen.getAllByText(/a@x.cl/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Pendientes" }));
    expect(screen.getAllByText(/a@x.cl/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/b@x.cl/)).not.toBeInTheDocument();
  });
});

describe("cierre de jornada", () => {
  it("exige confirmación explícita antes de cerrar", () => {
    render(
      <CerrarJornadaModal
        fecha="2026-11-27"
        detalle={detalle}
        onClose={() => {}}
        onCerrada={() => Promise.resolve()}
      />
    );

    const cerrar = screen.getByRole("button", { name: /Sí, cerrar jornada/i });
    expect(cerrar).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(cerrar).toBeEnabled();
  });
});

describe("conteo de bodega", () => {
  it("muestra un solo botón para agregar salidas y el resumen por categoría", async () => {
    vi.clearAllMocks();
    listarConteos.mockResolvedValue({
      results: [{
        id: 7, fecha: "2026-11-27", categoria: "5KG", categoria_nombre: "5 KG",
        salidas_manana: 2, en_bodega: 3, cambios: 0, pallets: 0, camiones_local: 0,
        salidas: [{ id: 1, camion_patente: "ABC123", cantidad: 2 }], total: 5,
      }],
    });

    render(<PanelConteoBodega onAviso={() => {}} />);

    await waitFor(() => expect(screen.getByRole("button", { name: /Agregar salida/i })).toBeInTheDocument());
    expect(screen.getAllByRole("button", { name: /Agregar salida/i })).toHaveLength(1);
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("crea los conteos faltantes al abrir salidas y muestra el modal global", async () => {
    vi.clearAllMocks();
    registrarConteo.mockResolvedValue([{ id: 9 }, { id: 10 }]);
    listarConteos
      .mockResolvedValueOnce({ results: [] })
      .mockResolvedValueOnce({
        results: [
          {
            id: 9, fecha: "2026-11-27", categoria: "5KG", categoria_nombre: "5 KG",
            salidas_manana: 0, en_bodega: 0, cambios: 0, pallets: 0, camiones_local: 0,
            salidas: [], total: 0,
          },
          {
            id: 10, fecha: "2026-11-27", categoria: "11KG", categoria_nombre: "11 KG",
            salidas_manana: 0, en_bodega: 0, cambios: 0, pallets: 0, camiones_local: 0,
            salidas: [], total: 0,
          },
        ],
      });

    render(<PanelConteoBodega onAviso={() => {}} />);

    await waitFor(() => expect(screen.getByRole("button", { name: /Agregar salida/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Agregar salida/i }));

    await waitFor(() => expect(registrarConteo).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/Salidas de camiones/i)).toBeInTheDocument());
    expect(screen.getByText(/4 productos del conteo/i)).toBeInTheDocument();
  });

  it("oculta los camiones en pana al agregar salidas", async () => {
    vi.clearAllMocks();
    listarCamiones.mockResolvedValue({
      results: [
        { id: 1, patente: "OPER01", estado: "OPERATIVO", estado_display: "Operativo", activo: true },
        { id: 2, patente: "PANA02", estado: "PANA", estado_display: "Pana", activo: true },
      ],
    });
    listarConteos.mockResolvedValue({
      results: [{
        id: 7, fecha: "2026-11-27", categoria: "5KG", categoria_nombre: "5 KG",
        salidas_manana: 0, en_bodega: 0, cambios: 0, pallets: 0, camiones_local: 0,
        salidas: [], total: 0,
      }],
    });

    render(<PanelConteoBodega onAviso={() => {}} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Agregar salida/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Agregar salida/i }));

    await waitFor(() => expect(screen.getByText("OPER01")).toBeInTheDocument());
    expect(screen.queryByText("PANA02")).not.toBeInTheDocument();
    expect(listarCamiones).toHaveBeenCalledWith({ activo: "true", estado: "OPERATIVO" });
  });

  it("muestra una fila por categoría y guarda el conteo en lote", async () => {
    vi.clearAllMocks();
    registrarConteo.mockResolvedValue([{ id: 1, total: 20 }]);

    render(<PanelConteoBodega onAviso={() => {}} />);

    await waitFor(() => expect(screen.getByRole("button", { name: /Ingresar conteo/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Ingresar conteo/i }));

    await waitFor(() => expect(screen.getByText(/Ingresar conteo de bodega/i)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Salidas de 5 KG/i), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/Bodega de 5 KG/i), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText(/Cambios de 5 KG/i), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/Pallets de 5 KG/i), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText(/Camiones local de 5 KG/i), { target: { value: "1" } });

    fireEvent.click(screen.getByRole("button", { name: /Guardar 4 categorías/i }));

    await waitFor(() => expect(registrarConteo).toHaveBeenCalledTimes(1));
    const payload = registrarConteo.mock.calls[0][0];
    expect(payload.filas).toHaveLength(2);
    expect(payload.filas[0]).toMatchObject({
      categoria: "5KG",
      salidas_manana: 3,
      en_bodega: 10,
      cambios: 2,
      pallets: 4,
      camiones_local: 1,
    });
  });
});

describe("perfil de Gustavo: pestaña de personal", () => {
  const datos = {
    perfil: { nivel: 1, xp: 0, monedas_gas_coin: 0, rango: "Novato", progreso_nivel: {} },
    insignias: [],
    insigniasConseguidas: [],
    eventos: [],
    misiones: [],
    resumenCap: null,
  };
  const gustavo = {
    nombre: "Gustavo",
    email: "gustavo.bodega@jorgegas.cl",
    es_gustavo: true,
    roles: ["BODEGUERO"],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    listarUsuariosAsistencia.mockResolvedValue([
      { id: 2, nombre: "Ana", email: "ana@jorgegas.cl", cargo: "BODEGUERO", cargo_nombre: "Bodeguero" },
    ]);
    obtenerAsistenciaPersonalDia.mockResolvedValue({
      fecha: "2026-11-27",
      personal: [
        {
          id: 5,
          usuario: { id: 2, nombre: "Ana", email: "ana@jorgegas.cl", cargo_nombre: "Bodeguero" },
          asistencia: null,
        },
      ],
      resumen: { SIN_REGISTRO: 1 },
    });
    registrarAsistenciaPersonal.mockResolvedValue({ id: 1 });
  });

  it("ofrece tomar foto con la cámara o elegir una de galería", async () => {
    const { container } = render(
      <PanelPerfil
        datos={datos}
        usuario={gustavo}
        cargando={false}
        error={null}
        onRecargar={() => {}}
      />
    );

    await waitFor(() => expect(screen.getByText("Tomar foto")).toBeInTheDocument());
    expect(screen.getByText("Elegir de galería")).toBeInTheDocument();

    const entradas = container.querySelectorAll('input[type="file"][accept="image/*"]');
    expect(entradas).toHaveLength(2);
    expect(entradas[0]).toHaveAttribute("capture", "user");
    expect(entradas[1]).not.toHaveAttribute("capture");
  });

  it("sube la foto seleccionada desde la cámara", async () => {
    const archivo = new File(["contenido"], "selfie.jpg", { type: "image/jpeg" });
    const { container } = render(
      <PanelPerfil
        datos={datos}
        usuario={gustavo}
        cargando={false}
        error={null}
        onRecargar={() => {}}
      />
    );

    await waitFor(() => expect(screen.getByText("Tomar foto")).toBeInTheDocument());
    const camara = container.querySelector('input[type="file"][capture="user"]');
    fireEvent.change(camara, { target: { files: [archivo] } });

    await waitFor(() => expect(actualizarMiPerfil).toHaveBeenCalledTimes(1));
    const payload = actualizarMiPerfil.mock.calls[0][0];
    expect(payload).toBeInstanceOf(FormData);
    expect(payload.get("foto")).toBeInstanceOf(File);
    expect(payload.get("nombre")).toBe("Gustavo");
  });

  it("muestra la pestaña Personal y permite tomar la asistencia", async () => {
    render(
      <PanelPerfil
        datos={datos}
        usuario={gustavo}
        cargando={false}
        error={null}
        onRecargar={() => {}}
      />
    );

    fireEvent.click(screen.getByRole("tab", { name: /Personal/i }));
    await waitFor(() => expect(screen.getByText("Personal y asistencia")).toBeInTheDocument());
    expect(screen.getByRole("combobox", { name: /Estado de Ana/i })).toHaveValue("");

    fireEvent.change(screen.getByRole("combobox", { name: /Estado de Ana/i }), {
      target: { value: "PRESENTE" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar asistencia de Ana/i }));

    await waitFor(() =>
      expect(registrarAsistenciaPersonal).toHaveBeenCalledWith({
        usuario: 2,
        fecha: expect.any(String),
        estado: "PRESENTE",
        observaciones: "",
      })
    );
  });

  it("oculta la pestaña Personal a otros usuarios", async () => {
    render(
      <PanelPerfil
        datos={datos}
        usuario={{ nombre: "Operario", email: "operario@jorgegas.cl", roles: ["BODEGUERO"] }}
        cargando={false}
        error={null}
        onRecargar={() => {}}
      />
    );
    await waitFor(() =>
      expect(screen.getByText(/Sin cambios de cargo registrados/i)).toBeInTheDocument()
    );
    expect(screen.queryByRole("tab", { name: /Personal/i })).not.toBeInTheDocument();
  });
});

describe("vista simple de Gustavo", () => {
  const gustavo = {
    nombre: "Gustavo",
    email: "gustavo.bodega@jorgegas.cl",
    roles: ["BODEGUERO"],
    es_gustavo: true,
  };

  it("detecta al usuario Gustavo", () => {
    expect(esGustavo(gustavo)).toBe(true);
    expect(esGustavo({ email: "otro@jorgegas.cl" })).toBe(false);
  });

  it("muestra solo cinco accesos y oculta la gamificación", () => {
    render(
      <AppShell
        usuario={gustavo}
        perfil={{ nivel: 4, monedas_gas_coin: 99, xp: 500, cargo_efectivo: "SUBENCARGADO_BODEGA" }}
        pestana="dashboard"
        onNavegar={() => {}}
        onLogout={() => {}}
      />
    );

    const movil = screen.getByRole("navigation", { name: "Navegación móvil" });
    expect(within(movil).getAllByRole("button")).toHaveLength(5);
    expect(screen.queryByRole("button", { name: "Misiones" })).not.toBeInTheDocument();
    expect(screen.queryByText(/PJG/)).not.toBeInTheDocument();
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
  });

  it("muestra un inicio operativo y sin puntos", async () => {
    render(<PanelInicioSimple usuario={gustavo} onNavegar={() => {}} />);

    expect(screen.getByText("Hola, Gustavo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Registrar conteo/i })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Últimos movimientos")).toBeInTheDocument());
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    expect(screen.queryByText(/PJG/)).not.toBeInTheDocument();
  });
});

describe("fotos de vehículos", () => {
  it("permite tomar la foto con la cámara o elegirla desde la galería", async () => {
    listarCamiones.mockResolvedValue({
      results: [{ id: 1, patente: "ABC123", estado: "OPERATIVO", activo: true }],
    });
    render(<PanelFlota usuario={{ nombre: "Gustavo", roles: [], es_gustavo: true }} />);

    fireEvent.click(await screen.findByRole("button", { name: "Foto" }));

    expect(screen.getByLabelText("Tomar foto del vehículo con la cámara")).toBeInTheDocument();
    expect(screen.getByLabelText("Elegir foto del vehículo desde la galería")).toBeInTheDocument();
  });
});
