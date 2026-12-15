// Lo que se ve al escanear el QR pegado en una pieza (sin cuenta): toda su información y sus fotos.
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "../../supabaseClient";
import logo from "../../assets/indeco-logo.png";
import { fechaCorta } from "./indecoUtils";
import "./indeco.css";

export default function IndecoPieza() {
  const { token } = useParams();
  const [p, setP] = useState(undefined); // undefined = cargando, null = no existe
  const [actual, setActual] = useState(0);
  const carrete = useRef(null);

  useEffect(() => {
    const antes = document.title;
    supabase.rpc("indeco_articulo_publico", { p_token: token }).then(({ data, error }) => {
      setP(error ? null : data || null);
      if (data) document.title = `${data.numParte || "Pieza"} · INDECO`;
    });
    return () => { document.title = antes; };
  }, [token]);

  const irA = (i) => { setActual(i); carrete.current?.scrollTo({ left: i * carrete.current.clientWidth, behavior: "smooth" }); };
  const alDeslizar = () => { const c = carrete.current; if (c) setActual(Math.round(c.scrollLeft / c.clientWidth)); };

  const fotos = p?.fotos || [];
  const movs = p?.movimientos || [];
  const ultSalida = movs.find((m) => m.tipo === "salida");
  const ultEntrada = movs.find((m) => m.tipo === "entrada");
  const dato = (t, v, todo) => <div className={todo ? "todo" : ""}><span>{t}</span><b>{v || "—"}</b></div>;

  return (
    <div className="indeco">
      <header className="ind-top" style={{ justifyContent: "center" }}>
        <img src={logo} alt="INDECO Attachment Solutions" className="ind-logo" />
      </header>
      <main className="ind-main" style={{ maxWidth: 720 }}>
        {p === undefined ? (
          <div className="ind-vacio">Cargando…</div>
        ) : p === null ? (
          <div className="ind-vacio ind-sube"><b>No encontramos esta pieza.</b>El código ya no es válido o la pieza se borró del inventario.</div>
        ) : (
          <>
            <section className="ind-sube" style={{ background: "#fff", borderRadius: 26, overflow: "hidden", boxShadow: "0 1px 2px rgba(0,0,0,.04), 0 12px 40px rgba(0,0,0,.06)" }}>
              {fotos.length ? (
                <div style={{ position: "relative" }}>
                  <div ref={carrete} onScroll={alDeslizar} style={{ display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none" }}>
                    {fotos.map((src, i) => (
                      <img key={i} src={src} alt={`Foto ${i + 1}`} style={{ flex: "0 0 100%", width: "100%", aspectRatio: "4 / 3", objectFit: "contain", background: "#f5f5f7", scrollSnapAlign: "start" }} />
                    ))}
                  </div>
                  {fotos.length > 1 && (
                    <div style={{ position: "absolute", bottom: 12, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 7 }}>
                      {fotos.map((_, i) => (
                        <button key={i} onClick={() => irA(i)} aria-label={`Foto ${i + 1}`}
                          style={{ width: i === actual ? 22 : 8, height: 8, borderRadius: 8, border: 0, padding: 0, cursor: "pointer", background: i === actual ? "#f9b800" : "rgba(0,0,0,.25)", transition: "width .4s cubic-bezier(.2,.8,.2,1), background .3s" }} />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ aspectRatio: "4 / 3", background: "#f5f5f7", display: "grid", placeItems: "center", color: "#c7c7cc" }}>Sin fotos</div>
              )}
              <div style={{ padding: "26px clamp(20px, 5vw, 34px) 30px" }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#d99f00", textTransform: "uppercase", letterSpacing: ".1em" }}>{p.inventario || "Inventario"} · Pz {p.pz}</div>
                <h1 style={{ fontSize: "clamp(30px, 7vw, 44px)", fontWeight: 700, margin: "8px 0 6px", wordBreak: "break-word" }}>{p.numParte || "Sin N. de parte"}</h1>
                <p style={{ color: "#6e6e73", fontSize: 17, margin: "0 0 24px", lineHeight: 1.45 }}>{p.descripcion}</p>
                <div className="ind-datos">
                  {dato("Cantidad", p.cantidad)}
                  {dato("Uso en", p.usoEn)}
                  {dato("Ubicación", p.ubicacion, true)}
                  {dato("Última salida", ultSalida ? `${ultSalida.cantidad} pz · ${fechaCorta(ultSalida.fecha)}` : "")}
                  {dato("Autorizó", ultSalida?.autorizo)}
                  {dato("Última entrada", ultEntrada ? `${ultEntrada.cantidad} pz · ${fechaCorta(ultEntrada.fecha)}` : "")}
                  {dato("Autorizó", ultEntrada?.autorizo)}
                </div>
              </div>
            </section>

            {movs.length > 0 && (
              <section className="ind-sube" style={{ "--i": 2, background: "#fff", borderRadius: 22, padding: "22px clamp(20px, 5vw, 34px)", marginTop: 18, boxShadow: "0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.04)" }}>
                <div className="ind-historial" style={{ marginTop: 0 }}>
                  <h3>Historial</h3>
                  {movs.map((m, i) => (
                    <div key={i} className="ind-mov">
                      <span className={"tipo " + m.tipo}>{m.tipo}</span>
                      <div>{m.cantidad} pz · autorizó <b>{m.autorizo}</b>{m.nota && <small>{m.nota}</small>}</div>
                      <div style={{ textAlign: "right" }}>{fechaCorta(m.fecha)}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <p style={{ textAlign: "center", color: "#86868b", fontSize: 12, marginTop: 26 }}>INDECO Attachment Solutions · MAQSOL</p>
          </>
        )}
      </main>
    </div>
  );
}
