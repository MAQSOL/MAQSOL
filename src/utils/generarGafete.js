const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// acceso (opcional): { usuario, nip } con los que entra al QR del equipo; nip vacío = tiene NIP propio
export function generarGafete(persona, logoUrl, acceso = null) {
  const nombre = esc(persona.nombre || 'Sin nombre')
  const puesto = esc(persona.puesto || 'Sin puesto')
  const sangre = esc(persona.tipoSangre || '')
  const tel    = esc(persona.telefono || '')
  const folio  = esc(persona.id || '')
  const usuario = acceso && acceso.usuario ? esc(acceso.usuario) : ''
  const nip     = acceso && acceso.nip ? esc(acceso.nip) : ''
  const logo    = logoUrl ? esc(logoUrl) : ''

  // Gafete vertical tamaño tarjeta (54 × 85.6 mm). En pantalla se ve más grande; al imprimir sale a su tamaño real.
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Gafete – ${nombre}</title>
<style>
  @page{size:54mm 85.6mm;margin:0;}
  *{margin:0;padding:0;box-sizing:border-box;}
  html,body{background:#ececec;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:#141414;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  body{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:28px 16px;}

  .escala{zoom:1.55;}
  .card{width:54mm;height:85.6mm;background:#fff;position:relative;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 10px 34px rgba(0,0,0,.18),0 1px 3px rgba(0,0,0,.08);}

  /* encabezado */
  .top{height:22.5mm;background:#8F1D2C;position:relative;flex-shrink:0;}
  .top::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:6mm;background:#fff;clip-path:polygon(0 100%,100% 0,100% 100%);}
  .top .marca{position:absolute;top:3.4mm;left:3.6mm;right:3.6mm;display:flex;align-items:center;justify-content:space-between;}
  .top .empresa{color:#fff;font-size:9pt;font-weight:900;letter-spacing:1.2px;line-height:1;}
  .top .empresa small{display:block;font-size:4.2pt;font-weight:700;letter-spacing:1.3px;opacity:.75;margin-top:.7mm;}
  .top .txt{color:#fff;font-size:4.6pt;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;opacity:.85;text-align:right;line-height:1.3;}

  /* foto */
  .foto{position:absolute;top:10.5mm;left:50%;transform:translateX(-50%);width:19.5mm;height:23mm;background:#f4f4f4;border:.6mm solid #fff;outline:.25mm solid #d9d9d9;overflow:hidden;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2;}
  .foto img{width:100%;height:100%;object-fit:cover;display:block;}
  .foto .vacia{display:flex;flex-direction:column;align-items:center;gap:1.2mm;color:#b5b5b5;font-size:5pt;font-weight:700;letter-spacing:.8px;}
  .foto:hover{outline-color:#8F1D2C;}

  /* datos */
  .cuerpo{flex:1;min-height:0;padding:12.5mm 3.6mm 1.6mm;text-align:center;display:flex;flex-direction:column;align-items:center;overflow:hidden;}
  .cuerpo > *{flex-shrink:0;}
  .logo{margin-top:auto;padding-top:1.2mm;height:10mm;flex-shrink:1;min-height:7mm;display:flex;align-items:flex-end;justify-content:center;}
  .logo img{height:100%;width:auto;display:block;}
  .nombre{font-size:10.5pt;font-weight:800;line-height:1.15;letter-spacing:-.1px;max-width:100%;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
  .puesto{margin-top:1.4mm;font-size:5.6pt;font-weight:800;color:#8F1D2C;letter-spacing:1.3px;text-transform:uppercase;}
  .linea{width:8mm;height:.5mm;background:#8F1D2C;margin:1.8mm auto 1.8mm;}

  .datos{width:100%;display:grid;grid-template-columns:var(--cols);border-top:.2mm solid #e4e4e4;border-bottom:.2mm solid #e4e4e4;}
  .dato{padding:1.3mm .5mm;min-width:0;}
  .dato + .dato{border-left:.2mm solid #e4e4e4;}
  .dato small{display:block;font-size:4.2pt;font-weight:700;letter-spacing:.9px;color:#8a8a8a;text-transform:uppercase;}
  .dato span{display:block;margin-top:.5mm;font-size:6.2pt;font-weight:800;color:#141414;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .dato.sangre span{color:#8F1D2C;}

  .acceso{margin-top:1.8mm;display:flex;border:.25mm solid #141414;}
  .acceso div{padding:.7mm 2.4mm;text-align:left;}
  .acceso div + div{border-left:.25mm solid #141414;}
  .acceso small{display:block;font-size:4pt;font-weight:800;letter-spacing:.8px;color:#8F1D2C;}
  .acceso span{font-size:7pt;font-weight:800;font-family:Consolas,'Courier New',monospace;}
  body.sin-acceso .acceso{display:none;}

  /* pie */
  .pie{height:5.6mm;background:#141414;color:#fff;display:flex;align-items:center;justify-content:center;gap:1.6mm;font-size:5pt;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;flex-shrink:0;position:relative;}
  .pie::before{content:"";position:absolute;top:0;left:0;right:0;height:.7mm;background:#8F1D2C;}
  .pie b{color:#e2a1aa;font-weight:800;}

  #foto-input{display:none;}

  .controls{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:28px;}
  .controls button{font-family:inherit;font-size:13px;font-weight:700;padding:10px 18px;cursor:pointer;border:2px solid #141414;letter-spacing:.2px;}
  .btn-foto{background:#fff;color:#141414;}
  .btn-acceso{background:#fff;color:#141414;}
  .btn-print{background:#8F1D2C;color:#fff;border-color:#8F1D2C!important;padding:10px 24px!important;}
  .controls button:hover{filter:brightness(.93);}
  .hint{font-size:11.5px;color:#8a8a8a;margin-top:10px;text-align:center;}

  @media (max-width:420px){.escala{zoom:1.25;}}
  @media print{
    html,body{background:#fff;padding:0;min-height:0;display:block;}
    .escala{zoom:1;}
    .card{box-shadow:none;}
    .controls,.hint{display:none!important;}
    .foto{outline:none;}
  }
</style>
</head>
<body>
<div class="escala">
  <div class="card" id="card">
    <div class="top">
      <div class="marca">
        <div class="empresa">MAQSOL<small>MAQSISTEM</small></div>
        <div class="txt">Personal<br/>autorizado</div>
      </div>
    </div>
    <div class="foto" id="foto-box" onclick="document.getElementById('foto-input').click()" title="Clic para agregar foto">
      <div class="vacia">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
        FOTO
      </div>
    </div>
    <div class="cuerpo">
      <div class="nombre">${nombre}</div>
      <div class="puesto">${puesto}</div>
      <div class="linea"></div>
      ${(() => {
        const ds = [folio && ['Empleado', folio, ''], sangre && ['Sangre', sangre, 'sangre'], tel && ['Teléfono', tel, '']].filter(Boolean)
        return ds.length ? `<div class="datos" style="--cols:${ds.map(([e]) => e === 'Teléfono' ? '1.7fr' : e === 'Sangre' ? '.8fr' : '1fr').join(' ')}">${ds.map(([e, v, c]) => `<div class="dato ${c}"><small>${e}</small><span>${v}</span></div>`).join('')}</div>` : ''
      })()}
      ${usuario ? `<div class="acceso"><div><small>USUARIO</small><span>${usuario}</span></div>${nip ? `<div><small>NIP</small><span>${nip}</span></div>` : ''}</div>` : ''}
      ${logo ? `<div class="logo"><img src="${logo}" alt="MAQSOL" onerror="this.parentNode.remove()"/></div>` : ''}
    </div>
    <div class="pie">maqsol.com.mx</div>
  </div>
</div>

<input type="file" id="foto-input" accept="image/*" capture="user"/>

<div class="controls">
  <button class="btn-foto" onclick="document.getElementById('foto-input').click()">Agregar foto</button>
  ${usuario ? `<button class="btn-acceso" onclick="document.body.classList.toggle('sin-acceso');this.textContent=document.body.classList.contains('sin-acceso')?'Mostrar usuario y NIP':'Ocultar usuario y NIP'">Ocultar usuario y NIP</button>` : ''}
  <button class="btn-print" onclick="window.print()">Imprimir gafete</button>
</div>
<p class="hint">Toca el recuadro de la foto o "Agregar foto" para ponerle su foto. Se imprime a tamaño tarjeta (5.4 × 8.6 cm).</p>

<script>
  document.getElementById('foto-input').addEventListener('change', function(e){
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(ev){
      const box = document.getElementById('foto-box');
      box.innerHTML = '';
      const img = document.createElement('img'); img.src = ev.target.result; img.alt = 'foto';
      box.appendChild(img);
    };
    reader.readAsDataURL(file);
  });
</script>
</body>
</html>`

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url  = URL.createObjectURL(blob)
  const w    = window.open(url, '_blank', 'noopener')
  if (w) setTimeout(() => URL.revokeObjectURL(url), 60000)
}
