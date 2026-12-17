// Portal INDECO (Attachment Solutions): solo Inventarios.
// Cada inventario tiene sus piezas: Pz, cantidad, N. de parte, descripción, uso en, ubicación,
// salidas y entradas (día y quién autorizó), hasta 6 fotos y su ficha con QR para pegar en la pieza.
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../supabaseClient";
import { useSharedTable } from "../../hooks/useSharedTable";
import { useAuth } from "../../contexts/AuthContext";
import OtpInput from "../../components/OtpInput";
import logo from "../../assets/indeco-logo.png";
import martillo from "../../assets/indeco-martillo.png";
import cancunFondo from "../../assets/indeco-cancun-fondo.png";
import cancunMontacargas from "../../assets/indeco-cancun-montacargas.png";
import cancunPalmaIzq from "../../assets/indeco-cancun-palma-izq.png";
import cancunPalmaDer from "../../assets/indeco-cancun-palma-der.png";
import cancunMar from "../../assets/indeco-cancun-mar.png";
import { MAX_FOTOS, hoyISO, fechaCorta, nuevoId, nuevoToken, numero, ultimos, miniatura, fotoLigera, imprimirFichas } from "./indecoUtils";
import "./indeco.css";

const sinId = ({ id, ...resto }) => { void id; return resto; };
// ilustración según la ciudad del inventario
const ilustracion = (nombre = "") => (/canc[uú]n/i.test(nombre) ? { fondo: cancunFondo, montacargas: cancunMontacargas, palmaIzq: cancunPalmaIzq, palmaDer: cancunPalmaDer, mar: cancunMar } : null);
// ojo para "ver la pieza" (dibujado aquí: contorno, iris amarillo y un brillo)
function IconoOjo({ tam = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={tam} height={tam} aria-hidden="true" className="ojo">
      <path d="M1.8 12C4.3 7.4 7.9 5 12 5s7.7 2.4 10.2 7c-2.5 4.6-6.1 7-10.2 7S4.3 16.6 1.8 12Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle className="iris" cx="12" cy="12" r="3.9" />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" />
      <circle cx="13.5" cy="10.5" r="0.9" fill="#fff" />
    </svg>
  );
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ""));

// la clave se revisa en el servidor; en esta pestaña se recuerda hasta cerrar el navegador
const MARCA_ACCESO = "indeco_acceso";

export default function IndecoPortal() {
  const { invId } = useParams();
  const [acceso, setAcceso] = useState(() => (sessionStorage.getItem(MARCA_ACCESO) === "1" ? "revisando" : "pedir"));

  useEffect(() => {
    if (acceso !== "revisando") return;
    supabase.rpc("indeco_tiene_acceso").then(({ data }) => {
      if (data === true) setAcceso("ok");
      else { sessionStorage.removeItem(MARCA_ACCESO); setAcceso("pedir"); }
    });
  }, [acceso]);

  useEffect(() => {
    const antes = document.title;
    document.title = "INDECO · Inventarios";
    return () => { document.title = antes; };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [invId]);

  return (
    <div className="indeco">
      <header className="ind-top">
        <Link to="/indeco" title="Inventarios"><img src={logo} alt="INDECO Attachment Solutions" className="ind-logo" /></Link>
        <Link to="/" className="ind-volver" style={{ marginLeft: "auto" }}>← MAQSISTEM</Link>
        <nav><Link to="/indeco" className="activo">Inventarios</Link></nav>
      </header>
      <main className="ind-main">
        {acceso === "ok" ? <Contenido invId={invId} />
          : acceso === "pedir" ? <PedirClave onEntrar={() => { sessionStorage.setItem(MARCA_ACCESO, "1"); setAcceso("ok"); }} />
          : <div className="ind-vacio">Cargando…</div>}
      </main>
    </div>
  );
}

function Contenido({ invId }) {
  const inventarios = useSharedTable("indeco_inventarios");
  const articulos = useSharedTable("indeco_articulos");
  return invId
    ? <VistaInventario key={invId} invId={invId} inventarios={inventarios} articulos={articulos} />
    : <Tablero inventarios={inventarios} articulos={articulos} />;
}

/* ================= clave para entrar ================= */
function PedirClave({ onEntrar }) {
  const [clave, setClave] = useState("");
  const [estado, setEstado] = useState("idle"); // idle | success | error
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function revisar(codigo) {
    if (enviando) return;
    setEnviando(true); setError("");
    const { data, error: e } = await supabase.rpc("entrar_indeco", { p_clave: codigo });
    setEnviando(false);
    if (!e && data?.ok) {
      setEstado("success");
      setTimeout(onEntrar, 450);
      return;
    }
    setEstado("error");
    setError(data?.error || "No se pudo revisar la clave. Intenta de nuevo.");
    setTimeout(() => { setEstado("idle"); setClave(""); document.querySelector(".ind-clave .otpinput-slot")?.focus(); }, 600);
  }

  return (
    <div className="ind-clave ind-sube">
      <div className="candado" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></svg>
      </div>
      <h1>Portal de inventarios</h1>
      <p>Escribe la clave para entrar.</p>
      <div className="casillas">
        <OtpInput length={6} value={clave} status={estado} autoFocus disabled={enviando} onChange={setClave} onComplete={revisar} />
      </div>
      <div className={"aviso" + (estado === "success" ? " bien" : "")}>
        {estado === "success" ? "✓ Bienvenido" : enviando ? "Revisando…" : error}
      </div>
    </div>
  );
}

/* ================= tablero: todos los inventarios ================= */
function Tablero({ inventarios, articulos }) {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const [nuevo, setNuevo] = useState(false);
  const mes = hoyISO().slice(0, 7);

  const resumen = useMemo(() => {
    const porInv = {};
    let piezas = 0, movMes = 0;
    for (const a of articulos.registros) {
      const r = (porInv[a.inventarioId] ||= { partes: 0, piezas: 0, ultimo: "" });
      r.partes++; r.piezas += numero(a.cantidad); piezas += numero(a.cantidad);
      for (const m of a.movimientos || []) {
        if ((m.fecha || "").startsWith(mes)) movMes++;
        if ((m.fecha || "") > r.ultimo) r.ultimo = m.fecha;
      }
    }
    return { porInv, piezas, movMes };
  }, [articulos.registros, mes]);
  const lista = [...inventarios.registros].sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es"));

  async function borrarInventario(inv) {
    const partes = resumen.porInv[inv.id]?.partes || 0;
    if (partes) { alert(`«${inv.nombre}» todavía tiene ${partes} pieza${partes === 1 ? "" : "s"}. Primero bórralas desde adentro del inventario.`); return; }
    if (!window.confirm(`¿Eliminar el inventario «${inv.nombre}»? No se puede deshacer.`)) return;
    await inventarios.eliminar(inv.id);
  }

  return (
    <>
      <section className="ind-hero ind-sube">
        <div style={{ position: "relative" }}>
          <div className="eyebrow">Attachment Solutions</div>
          <h1>Inventarios.</h1>
          <p>Cada pieza con su número de parte, dónde está, quién autorizó su salida y su entrada, y su ficha con QR para pegarla.</p>
          <div className="ind-cifras">
            <div><b>{fmt(resumen.piezas)}</b><span>Piezas en existencia</span></div>
            <div><b>{resumen.movMes}</b><span>Movimientos este mes</span></div>
          </div>
        </div>
        <img src={martillo} alt="" className="martillo" />
      </section>

      <div className="ind-seccion ind-sube" style={{ "--i": 2 }}>
        <div><h2>Tus inventarios</h2><p>Toca uno para ver sus piezas.</p></div>
        <button className="ind-btn primario" onClick={() => setNuevo(true)}>＋ Nuevo inventario</button>
      </div>

      {inventarios.loading && !lista.length ? (
        <div className="ind-vacio">Cargando…</div>
      ) : (
        <div className="ind-grid">
          {lista.map((inv, i) => {
            const r = resumen.porInv[inv.id] || { partes: 0, piezas: 0, ultimo: "" };
            const dibujo = ilustracion(inv.nombre);
            return (
              <div key={inv.id} className={"ind-card-caja" + (dibujo ? " ancha" : "")}>
              {isAdmin && (
                <button type="button" className="ind-borrar" title="Eliminar inventario" aria-label={`Eliminar inventario ${inv.nombre}`} onClick={() => borrarInventario(inv)}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" />
                  </svg>
                </button>
              )}
              <button className={"ind-card ind-sube" + (dibujo ? " con-dibujo" : "")} style={{ "--i": i + 3 }} onClick={() => navigate(`/indeco/${inv.id}`)}>
                <span className="flecha">→</span>
                {dibujo && (
                  <div className="dibujo" aria-hidden="true">
                    <span className="sombra" />
                    <div className="escena">
                      <img src={dibujo.fondo} alt="" />
                      <span className="mar" style={{ WebkitMaskImage: `url(${dibujo.mar})`, maskImage: `url(${dibujo.mar})` }} />
                      <img src={dibujo.montacargas} alt="" className="montacargas" />
                      <img src={dibujo.palmaIzq} alt="" className="palma izq" />
                      <img src={dibujo.palmaDer} alt="" className="palma der" />
                    </div>
                  </div>
                )}
                <div>
                  <div className="barra" />
                  <h3>{inv.nombre}</h3>
                  {inv.nota && <div className="nota">{inv.nota}</div>}
                </div>
                <div className="datos">
                  <div><b>{r.partes}</b><span>N. de parte</span></div>
                  <div><b>{fmt(r.piezas)}</b><span>Piezas</span></div>
                  <div><b style={{ fontSize: 15, marginTop: 6 }}>{r.ultimo ? fechaCorta(r.ultimo) : "—"}</b><span>Último movimiento</span></div>
                </div>
              </button>
              </div>
            );
          })}
          <button className="ind-card nueva ind-sube" style={{ "--i": lista.length + 3 }} onClick={() => setNuevo(true)}>
            <span className="mas">＋</span>Nuevo inventario
          </button>
        </div>
      )}

      {nuevo && (
        <InventarioModal
          onCerrar={() => setNuevo(false)}
          onGuardar={async (datos) => {
            const id = nuevoId("I");
            if (await inventarios.guardar(id, { ...datos, creadoEn: new Date().toISOString() })) { setNuevo(false); navigate(`/indeco/${id}`); }
          }}
        />
      )}
    </>
  );
}

/* ================= un inventario y sus piezas ================= */
function VistaInventario({ invId, inventarios, articulos }) {
  const navigate = useNavigate();
  const { isAdmin, profile } = useAuth();
  const inv = inventarios.registros.find((x) => x.id === invId);
  const [buscar, setBuscar] = useState("");
  const [sel, setSel] = useState(() => new Set());
  const [editarInv, setEditarInv] = useState(false);
  const [editarArt, setEditarArt] = useState(null); // {} = nueva
  const [moverArt, setMoverArt] = useState(null);
  const [verId, setVerId] = useState(null);

  const piezas = useMemo(
    () => articulos.registros.filter((a) => a.inventarioId === invId).sort((a, b) => numero(a.pz) - numero(b.pz) || (a.numParte || "").localeCompare(b.numParte || "")),
    [articulos.registros, invId]
  );
  const lista = useMemo(() => {
    const b = buscar.trim().toLowerCase();
    if (!b) return piezas;
    return piezas.filter((a) => [a.pz, a.numParte, a.descripcion, a.usoEn, a.ubicacion].join(" ").toLowerCase().includes(b));
  }, [piezas, buscar]);
  const ver = verId ? piezas.find((a) => a.id === verId) : null;
  const siguientePz = String(piezas.reduce((m, a) => Math.max(m, numero(a.pz)), 0) + 1);
  const total = piezas.reduce((s, a) => s + numero(a.cantidad), 0);

  if (!inv) {
    return inventarios.loading
      ? <div className="ind-vacio">Cargando…</div>
      : <div className="ind-vacio"><b>Ese inventario ya no existe.</b><Link to="/indeco">Ver inventarios</Link></div>;
  }

  const alternar = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todosMarcados = lista.length > 0 && lista.every((a) => sel.has(a.id));
  const fichasSel = piezas.filter((a) => sel.has(a.id));

  async function borrarPieza(a) {
    if (!window.confirm(`¿Borrar la pieza ${a.numParte || a.descripcion || ""}? También se borran sus fotos y su historial.`)) return;
    await supabase.from("indeco_fotos").delete().eq("data->>articuloId", a.id);
    if (await articulos.eliminar(a.id)) { setVerId(null); setSel((s) => { const n = new Set(s); n.delete(a.id); return n; }); }
  }

  return (
    <>
      <div className="ind-migas ind-sube">
        <Link to="/indeco" className="ind-regresar">← Regresar</Link>
        <span><Link to="/indeco">Inventarios</Link> &nbsp;/&nbsp; {inv.nombre}</span>
      </div>
      <div className="ind-titulo ind-sube" style={{ "--i": 1 }}>
        <div>
          <h1>{inv.nombre}</h1>
          <p>{piezas.length} número{piezas.length === 1 ? "" : "s"} de parte · {fmt(total)} pieza{total === 1 ? "" : "s"} en existencia{inv.nota ? " · " + inv.nota : ""}</p>
        </div>
        <div className="ind-acciones">
          <button className="ind-btn claro" onClick={() => setEditarInv(true)}>Editar inventario</button>
          <button className="ind-btn primario" onClick={() => setEditarArt({})}>＋ Agregar pieza</button>
        </div>
      </div>

      <div className="ind-acciones ind-sube" style={{ "--i": 2, marginBottom: 16 }}>
        <input className="ind-buscar" placeholder="Buscar por N. de parte, descripción, uso o ubicación" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        <button className="ind-btn oscuro" disabled={!fichasSel.length} onClick={() => imprimirFichas(fichasSel)}>
          Imprimir fichas QR{fichasSel.length ? ` (${fichasSel.length})` : ""}
        </button>
      </div>

      <div className="ind-tabla-caja ind-sube" style={{ "--i": 3 }}>
        {!piezas.length ? (
          <div className="ind-vacio"><b>Todavía no hay piezas.</b>Agrega la primera con «＋ Agregar pieza».</div>
        ) : !lista.length ? (
          <div className="ind-vacio"><b>Sin resultados.</b>Nada coincide con «{buscar}».</div>
        ) : (
          <div className="ind-tabla-scroll">
            <table className="ind-tabla">
              <thead>
                <tr>
                  <th onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className="ind-check" title="Marcar todas para imprimir fichas" checked={todosMarcados}
                      onChange={() => setSel((s) => { const n = new Set(s); lista.forEach((a) => (todosMarcados ? n.delete(a.id) : n.add(a.id))); return n; })} />
                  </th>
                  <th></th><th>Pz</th><th>Cantidad</th><th>N. de parte</th><th>Descripción</th><th>Uso en</th><th>Ubicación</th>
                  <th className="grupo-sal">Salida</th><th className="grupo-sal">Día de salida</th><th className="grupo-sal">Autorizó</th>
                  <th className="grupo-ent">Entrada</th><th className="grupo-ent">Día de entrada</th><th className="grupo-ent">Autorizó</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((a, i) => {
                  const { salida, entrada } = ultimos(a);
                  const cant = numero(a.cantidad);
                  return (
                    <tr key={a.id} onClick={() => setVerId(a.id)} style={{ animationDelay: `${Math.min(i, 20) * 25}ms` }}>
                      <td onClick={(e) => e.stopPropagation()}><input type="checkbox" className="ind-check" checked={sel.has(a.id)} onChange={() => alternar(a.id)} /></td>
                      <td>
                        <button type="button" className={"ind-ver" + (a.miniatura ? " con-foto" : "")} title="Ver pieza" aria-label={`Ver pieza ${a.numParte || a.pz || ""}`}
                          onClick={(e) => { e.stopPropagation(); setVerId(a.id); }}>
                          {a.miniatura && <img src={a.miniatura} alt="" className="mini" />}
                          <span className="ind-ver-ojo"><IconoOjo /></span>
                        </button>
                      </td>
                      <td className="num">{a.pz}</td>
                      <td><span className={"ind-cant num" + (cant <= 0 ? " cero" : "")}>{fmt(cant)}</span></td>
                      <td className="parte">{a.numParte || <span className="gris">—</span>}</td>
                      <td className="texto">{a.descripcion}</td>
                      <td>{a.usoEn}</td>
                      <td>{a.ubicacion}</td>
                      <td className="num">{salida ? salida.cantidad : <span className="gris">—</span>}</td>
                      <td className="num">{salida ? fechaCorta(salida.fecha) : ""}</td>
                      <td>{salida?.autorizo || ""}</td>
                      <td className="num">{entrada ? entrada.cantidad : <span className="gris">—</span>}</td>
                      <td className="num">{entrada ? fechaCorta(entrada.fecha) : ""}</td>
                      <td>{entrada?.autorizo || ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editarInv && (
        <InventarioModal
          inv={inv}
          onCerrar={() => setEditarInv(false)}
          onGuardar={async (datos) => { if (await inventarios.guardar(inv.id, { ...sinId(inv), ...datos })) setEditarInv(false); }}
          onEliminar={isAdmin ? async () => {
            if (piezas.length) { alert("Primero borra o mueve sus piezas; el inventario tiene " + piezas.length + "."); return; }
            if (!window.confirm(`¿Borrar el inventario «${inv.nombre}»?`)) return;
            if (await inventarios.eliminar(inv.id)) navigate("/indeco");
          } : null}
        />
      )}
      {editarArt && (
        <ArticuloModal
          art={editarArt.id ? editarArt : null}
          invId={invId}
          siguientePz={siguientePz}
          guardar={articulos.guardar}
          onCerrar={() => setEditarArt(null)}
        />
      )}
      {moverArt && (
        <MovimientoModal
          art={moverArt}
          quien={profile?.nombre_completo || profile?.apodo || ""}
          onCerrar={() => setMoverArt(null)}
          onGuardar={async (art, mov, nuevaCantidad) => {
            const ok = await articulos.guardar(art.id, { ...sinId(art), cantidad: fmt(nuevaCantidad), movimientos: [...(art.movimientos || []), mov] });
            if (ok) setMoverArt(null);
          }}
        />
      )}
      {ver && !editarArt && !moverArt && (
        <DetalleModal
          art={ver}
          onCerrar={() => setVerId(null)}
          onEditar={() => setEditarArt(ver)}
          onMovimiento={() => setMoverArt(ver)}
          onFicha={() => imprimirFichas([ver])}
          onEliminar={isAdmin ? () => borrarPieza(ver) : null}
        />
      )}
    </>
  );
}

/* ================= ventanas ================= */
function Ventana({ children, onCerrar, ancha }) {
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCerrar]);
  return (
    <div className="ind-fondo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className={"ind-ventana" + (ancha ? " ancha" : "")}>{children}</div>
    </div>
  );
}

const Campo = ({ t, todo, children }) => <label className={"ind-campo" + (todo ? " todo" : "")}><span>{t}</span>{children}</label>;

function InventarioModal({ inv, onCerrar, onGuardar, onEliminar }) {
  const [nombre, setNombre] = useState(inv?.nombre || "");
  const [nota, setNota] = useState(inv?.nota || "");
  const [enviando, setEnviando] = useState(false);
  return (
    <Ventana onCerrar={onCerrar}>
      <h2>{inv ? "Editar inventario" : "Nuevo inventario"}</h2>
      <p className="sub">Por ejemplo: «Almacén Cancún», «Refacciones HP 700» o «Taller».</p>
      <div className="ind-campos">
        <Campo t="Nombre" todo><input autoFocus maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
        <Campo t="Nota (opcional)" todo><input maxLength={160} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
      </div>
      <div className="ind-pie">
        {onEliminar && <button className="ind-btn peligro" onClick={onEliminar}>Borrar inventario</button>}
        <div className="der">
          <button className="ind-btn claro" onClick={onCerrar}>Cancelar</button>
          <button className="ind-btn primario" disabled={!nombre.trim() || enviando}
            onClick={async () => { setEnviando(true); await onGuardar({ nombre: nombre.trim(), nota: nota.trim() }); setEnviando(false); }}>
            {enviando ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </Ventana>
  );
}

async function fotosDe(articuloId) {
  const { data } = await supabase.from("indeco_fotos").select("id, data").eq("data->>articuloId", articuloId);
  return (data || []).sort((a, b) => numero(a.data.orden) - numero(b.data.orden)).map((f) => f.data.contenido);
}

function ArticuloModal({ art, invId, siguientePz, guardar, onCerrar }) {
  const [f, setF] = useState({
    pz: art?.pz ?? siguientePz, cantidad: art?.cantidad ?? "1", numParte: art?.numParte || "",
    descripcion: art?.descripcion || "", usoEn: art?.usoEn || "", ubicacion: art?.ubicacion || ""
  });
  const [fotos, setFotos] = useState(art ? null : []);
  const [cambiaronFotos, setCambiaronFotos] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => { if (art) fotosDe(art.id).then(setFotos); }, [art]);

  async function agregarFotos(archivos) {
    setError("");
    const libres = MAX_FOTOS - (fotos?.length || 0);
    const lista = [...archivos].filter((a) => a.type.startsWith("image/")).slice(0, libres);
    if (archivos.length > libres) setError(`Máximo ${MAX_FOTOS} fotos por pieza.`);
    try {
      const nuevas = [];
      for (const a of lista) nuevas.push(await fotoLigera(a));
      setFotos((x) => [...(x || []), ...nuevas]);
      setCambiaronFotos(true);
    } catch (e) { setError(e.message || "No se pudo leer la foto."); }
  }
  const quitarFoto = (i) => { setFotos((x) => x.filter((_, j) => j !== i)); setCambiaronFotos(true); };
  const hacerPrincipal = (i) => { setFotos((x) => [x[i], ...x.filter((_, j) => j !== i)]); setCambiaronFotos(true); };

  async function enviar() {
    if (!f.numParte.trim() && !f.descripcion.trim()) { setError("Escribe al menos el N. de parte o la descripción."); return; }
    if (f.cantidad !== "" && !Number.isFinite(Number(String(f.cantidad).replace(",", ".")))) { setError("La cantidad debe ser un número."); return; }
    setEnviando(true); setError("");
    try {
      const id = art?.id || nuevoId("A");
      const lista = fotos || [];
      if (cambiaronFotos) {
        const { error: e1 } = await supabase.from("indeco_fotos").delete().eq("data->>articuloId", id);
        if (e1) throw e1;
        if (lista.length) {
          const { error: e2 } = await supabase.from("indeco_fotos").upsert(lista.map((contenido, orden) => ({ id: `${id}|${orden}`, data: { articuloId: id, orden, contenido }, updated_at: new Date().toISOString() })));
          if (e2) throw e2;
        }
      }
      const datos = {
        ...(art ? sinId(art) : { creadoEn: new Date().toISOString(), movimientos: [] }),
        ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v).trim()])),
        inventarioId: art?.inventarioId || invId,
        qrToken: art?.qrToken || nuevoToken()
      };
      if (cambiaronFotos || !art) { datos.fotos = lista.length; datos.miniatura = lista[0] ? await miniatura(lista[0]) : ""; }
      if (await guardar(id, datos)) onCerrar();
    } catch (e) {
      setError("No se pudo guardar: " + (e.message || "intenta de nuevo."));
    }
    setEnviando(false);
  }

  return (
    <Ventana onCerrar={onCerrar} ancha>
      <h2>{art ? "Editar pieza" : "Agregar pieza"}</h2>
      <p className="sub">Las salidas y entradas se registran aparte, con quién las autorizó.</p>
      <div className="ind-campos" style={{ gridTemplateColumns: "110px 130px 1fr" }}>
        <Campo t="Pz"><input inputMode="numeric" maxLength={10} value={f.pz} onChange={set("pz")} /></Campo>
        <Campo t="Cantidad"><input inputMode="decimal" maxLength={12} value={f.cantidad} onChange={set("cantidad")} /></Campo>
        <Campo t="N. de parte"><input autoFocus maxLength={60} value={f.numParte} onChange={set("numParte")} /></Campo>
      </div>
      <div className="ind-campos" style={{ marginTop: 14 }}>
        <Campo t="Descripción" todo><textarea maxLength={400} value={f.descripcion} onChange={set("descripcion")} /></Campo>
        <Campo t="Uso en"><input maxLength={120} placeholder="Ej. Martillo HP 700" value={f.usoEn} onChange={set("usoEn")} /></Campo>
        <Campo t="Ubicación"><input maxLength={120} placeholder="Ej. Rack A · nivel 2" value={f.ubicacion} onChange={set("ubicacion")} /></Campo>
      </div>

      <div className="ind-campo" style={{ marginTop: 18 }}>
        <span>Fotos ({fotos?.length || 0} de {MAX_FOTOS}) · la primera es la principal</span>
        {fotos === null ? <div style={{ color: "#86868b", fontSize: 13 }}>Cargando fotos…</div> : (
          <div className="ind-fotos">
            {fotos.map((src, i) => (
              <div key={i} className="ind-foto" title={i ? "Toca para hacerla principal" : "Foto principal"} onClick={() => i && hacerPrincipal(i)} style={{ cursor: i ? "pointer" : "default" }}>
                <img src={src} alt="" />
                <button className="quitar" title="Quitar foto" onClick={(e) => { e.stopPropagation(); quitarFoto(i); }}>✕</button>
                {i === 0 && <span className="principal">Principal</span>}
              </div>
            ))}
            {fotos.length < MAX_FOTOS && (
              <label className="ind-foto agregar" title="Agregar fotos">＋
                <input type="file" accept="image/*" multiple hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
        )}
      </div>

      {error && <div className="ind-error">{error}</div>}
      <div className="ind-pie">
        <div className="der">
          <button className="ind-btn claro" onClick={onCerrar}>Cancelar</button>
          <button className="ind-btn primario" disabled={enviando || fotos === null} onClick={enviar}>{enviando ? "Guardando…" : "Guardar pieza"}</button>
        </div>
      </div>
    </Ventana>
  );
}

function MovimientoModal({ art, quien, onCerrar, onGuardar }) {
  const [tipo, setTipo] = useState("salida");
  const [cantidad, setCantidad] = useState("1");
  const [fecha, setFecha] = useState(hoyISO());
  const [autorizo, setAutorizo] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const existencia = numero(art.cantidad);

  async function enviar() {
    const c = numero(cantidad);
    if (!(c > 0)) { setError("Escribe una cantidad mayor a 0."); return; }
    if (tipo === "salida" && c > existencia) { setError(`Solo hay ${fmt(existencia)} en existencia.`); return; }
    if (!fecha) { setError("Escribe el día."); return; }
    if (!autorizo.trim()) { setError("Escribe quién lo autorizó."); return; }
    setEnviando(true); setError("");
    await onGuardar(art, { id: nuevoId("M"), tipo, cantidad: fmt(c), fecha, autorizo: autorizo.trim(), nota: nota.trim(), en: new Date().toISOString(), registro: quien },
      tipo === "salida" ? existencia - c : existencia + c);
    setEnviando(false);
  }

  return (
    <Ventana onCerrar={onCerrar}>
      <h2>Salida o entrada</h2>
      <p className="sub">{art.numParte || art.descripcion} · hay <b>{fmt(existencia)}</b> en existencia</p>
      <div className="ind-segmento">
        <button className={tipo === "salida" ? "activo" : ""} onClick={() => setTipo("salida")}>↑ Salida</button>
        <button className={tipo === "entrada" ? "activo" : ""} onClick={() => setTipo("entrada")}>↓ Entrada</button>
      </div>
      <div className="ind-campos">
        <Campo t="Cantidad"><input inputMode="decimal" autoFocus value={cantidad} onChange={(e) => setCantidad(e.target.value)} /></Campo>
        <Campo t={tipo === "salida" ? "Día de salida" : "Día de entrada"}><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
        <Campo t={tipo === "salida" ? "Autorizó la salida" : "Quién autorizó la entrada"} todo><input maxLength={80} value={autorizo} onChange={(e) => setAutorizo(e.target.value)} /></Campo>
        <Campo t="Nota (opcional)" todo><input maxLength={200} placeholder={tipo === "salida" ? "Ej. para la obra Torre Sur" : "Ej. regresó del taller"} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
      </div>
      {error && <div className="ind-error">{error}</div>}
      <div className="ind-pie">
        <div className="der">
          <button className="ind-btn claro" onClick={onCerrar}>Cancelar</button>
          <button className="ind-btn primario" disabled={enviando} onClick={enviar}>{enviando ? "Guardando…" : tipo === "salida" ? "Registrar salida" : "Registrar entrada"}</button>
        </div>
      </div>
    </Ventana>
  );
}

function DetalleModal({ art, onCerrar, onEditar, onMovimiento, onFicha, onEliminar }) {
  const [fotos, setFotos] = useState(null);
  const [actual, setActual] = useState(0);
  useEffect(() => { fotosDe(art.id).then((f) => { setFotos(f); setActual(0); }); }, [art.id, art.fotos, art.miniatura]);
  const { movs } = ultimos(art);
  const dato = (t, v, todo) => <div className={todo ? "todo" : ""}><span>{t}</span><b>{v || "—"}</b></div>;

  return (
    <Ventana onCerrar={onCerrar} ancha>
      <div className="ind-detalle">
        <div className="ind-galeria">
          {fotos === null ? <div className="grande vacia">Cargando…</div>
            : fotos.length ? <img className="grande" src={fotos[actual]} alt="" />
            : <div className="grande vacia">Sin fotos</div>}
          {fotos?.length > 1 && (
            <div className="tiras">{fotos.map((src, i) => <img key={i} src={src} alt="" className={i === actual ? "activa" : ""} onClick={() => setActual(i)} />)}</div>
          )}
        </div>
        <div>
          <div style={{ fontSize: 12.5, color: "#86868b", fontWeight: 600 }}>Pz {art.pz}</div>
          <h2 style={{ marginTop: 2 }}>{art.numParte || "Sin N. de parte"}</h2>
          <p className="sub" style={{ marginBottom: 18 }}>{art.descripcion}</p>
          <div className="ind-datos">
            {dato("Cantidad", fmt(numero(art.cantidad)))}
            {dato("Uso en", art.usoEn)}
            {dato("Ubicación", art.ubicacion, true)}
          </div>
          <div className="ind-acciones" style={{ marginTop: 22 }}>
            <button className="ind-btn primario" onClick={onMovimiento}>Salida / entrada</button>
            <button className="ind-btn oscuro" onClick={onFicha}>Ficha QR</button>
            <button className="ind-btn claro" onClick={onEditar}>Editar</button>
          </div>
        </div>
      </div>
      <div className="ind-historial">
        <h3>Historial</h3>
        {!movs.length ? <div style={{ color: "#86868b", fontSize: 13.5 }}>Sin salidas ni entradas todavía.</div> : movs.map((m) => (
          <div key={m.id || m.en} className="ind-mov">
            <span className={"tipo " + m.tipo}>{m.tipo}</span>
            <div>{m.cantidad} pz · autorizó <b>{m.autorizo}</b>{m.nota && <small>{m.nota}</small>}</div>
            <div style={{ textAlign: "right" }}>{fechaCorta(m.fecha)}{m.registro && <small>registró {m.registro}</small>}</div>
          </div>
        ))}
      </div>
      <div className="ind-pie">
        {onEliminar && <button className="ind-btn peligro chico" onClick={onEliminar}>Borrar pieza</button>}
        <div className="der"><button className="ind-btn claro" onClick={onCerrar}>Cerrar</button></div>
      </div>
    </Ventana>
  );
}
