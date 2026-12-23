import { useRef, useState } from 'react'
import Sidebar from '../../components/Sidebar'
import { supabase } from '../../supabaseClient'
import { descargarExcelBonito, nombreArchivoFecha } from '../../utils/exportExcel'
import { abrirDocPDF, encabezadoDoc, pieDoc, hoyMX, esc } from '../../utils/pdfFormato'
import DeleteButton from '../../components/DeleteButton'
import { useSharedTable, useCatalogo, useListaCompartida } from '../../hooks/useSharedTable'
import QrEquipoModal from '../../components/QrEquipoModal'
import { conHoras } from '../../utils/horometro'
import CampoDiferido from '../../components/CampoDiferido'
import { IconoMas, IconoLapiz } from '../../components/Icons'
import { descargarExpedienteEquipoPDF } from '../../utils/expedienteEquipo'
import CargandoMaq from '../../components/CargandoMaq'
import CampoFecha from "../../components/CampoFecha"
import { tokenFresco } from '../../utils/sesion'

const VINO = 'var(--acento)'
const KEY_EQUIPOS = 'equiposInternos'
const KEY_OPERADORES = 'operadoresMaqsol'
const KEY_TIPOS = 'tiposEquipoInterno'
const KEY_UBICACIONES = 'ubicacionesMaqsol'

const TIPOS_INICIALES = ['Manipulador telescópico','Montacargas','Plataforma de tijera','Plataforma articulada','Minicargador','Retroexcavadora','Torre de iluminación','Generador']

const TIPOS_FILTRO = ['Aceite','Aire primario','Aire secundario','Aire de cabina','Aire acondicionado','Aire (tercer filtro)','Combustible','Hidráulico','Otro']
// filtros guardados antes como 'Aire' (sin especificar) siguen apareciendo en su lista hasta que se cambien
// clase del filtro para agruparlos en la ficha (los recién agregados, sin tipo, van arriba)
const CLASES_FILTRO = ['Sin tipo','Aire','Aceite','Combustible','Hidráulico','Otro']
const claseFiltro = (tipo) => !tipo ? 'Sin tipo' : /^aire/i.test(tipo) ? 'Aire' : (['Aceite','Combustible','Hidráulico'].includes(tipo) ? tipo : 'Otro')
// orden: por clase, luego por tipo (primario, secundario, cabina...), y si empatan, como se capturaron
const ordenarFiltros = (lista) => (lista||[]).map((f,i)=>({f,i})).sort((a,b)=>
  CLASES_FILTRO.indexOf(claseFiltro(a.f.tipo))-CLASES_FILTRO.indexOf(claseFiltro(b.f.tipo)) ||
  TIPOS_FILTRO.indexOf(a.f.tipo)-TIPOS_FILTRO.indexOf(b.f.tipo) || a.i-b.i).map(x=>x.f)
// marcas más usadas; "Otra" deja escribir cualquier otra
// Aceites del mantenimiento: de cajón va DELO 400; se pueden agregar más (motor, transmisión, hidráulico…)
const ACEITES = ['DELO 400 15W-40','DELO 400 SAE 30','DELO 400 SAE 40','HIDRÁULICO AW 68','HIDRÁULICO AW 46','HIDRÁULICO AW 32','TRANSMISIÓN 10W','TRANSMISIÓN SAE 30','80W-90','85W-140','ATF']
const DONDE_ACEITE = ['MOTOR','TRANSMISIÓN','HIDRÁULICO','DIFERENCIAL','MANDOS FINALES','OTRO']
const INSUMOS_RAPIDOS = ['ACEITE HIDRÁULICO','ANTICONGELANTE','GRASA','ACEITE DE TRANSMISIÓN','LÍQUIDO DE FRENOS','LIMPIADOR DE CONTACTOS','DESENGRASANTE']
const aceiteNuevo = () => ({id:uid(),donde:'MOTOR',tipo:'DELO 400 15W-40',cantidad:''})
// texto corto de los aceites (para la vista, el PDF y los registros viejos)
const textoAceites = (lista) => (lista||[]).filter(a=>a.tipo).map(a=>[a.donde,a.tipo,a.cantidad].filter(Boolean).join(' — ')).join('\n')
// mantenimientos viejos traían el aceite como texto libre
const aceitesDe = (m) => Array.isArray(m.aceites) ? m.aceites : (m.aceiteDetalle ? [{id:uid(),donde:'',tipo:m.aceiteDetalle,cantidad:''}] : [])

function FilaAceite({a,onCambio,onQuitar}){
  const lista=ACEITES.includes(a.tipo)||!a.tipo
  const[otro,setOtro]=useState(!lista)
  const sel={...S.input,padding:'9px 10px'}
  return(
    <div style={{display:'grid',gridTemplateColumns:'150px 1.4fr 1fr auto',gap:8,marginBottom:6,alignItems:'center'}}>
      <select style={sel} value={a.donde||''} title="Dónde se puso" onChange={ev=>onCambio({...a,donde:ev.target.value})}>
        <option value="">¿Dónde?</option>{DONDE_ACEITE.map(x=><option key={x}>{x}</option>)}
      </select>
      {otro
        ?<div style={{display:'flex',gap:6}}><input style={{...S.input,flex:1}} autoFocus placeholder="Escribe el aceite" value={a.tipo} onChange={ev=>onCambio({...a,tipo:ev.target.value})}/><button type="button" style={S.btnGrisSm} title="Elegir de la lista" onClick={()=>{setOtro(false);onCambio({...a,tipo:ACEITES[0]})}}>Lista</button></div>
        :<select style={sel} value={a.tipo||''} title="Tipo de aceite" onChange={ev=>{if(ev.target.value==='__otro__'){setOtro(true);onCambio({...a,tipo:''});return}onCambio({...a,tipo:ev.target.value})}}>
          {ACEITES.map(x=><option key={x}>{x}</option>)}<option value="__otro__">Otro (escribir)…</option>
        </select>}
      <input style={S.input} placeholder="Cantidad (ej. 12 L)" value={a.cantidad||''} onChange={ev=>onCambio({...a,cantidad:ev.target.value})}/>
      <DeleteButton size="sm" title="Quitar este aceite" onConfirm={onQuitar}/>
    </div>
  )
}

// quién autoriza: de cajón uno de los dos; "Otro" para escribir
const AUTORIZAN = ['LIC. FRANCISCO TORRES','ING. DAMIÁN TORRES']
function Autoriza({valor,onCambio}){
  const[otro,setOtro]=useState(!!valor&&!AUTORIZAN.includes(String(valor).toUpperCase()))
  if(otro)return(
    <div style={{display:'flex',gap:6}}>
      <input style={{...S.input,flex:1}} autoFocus placeholder="Escribe el nombre" value={valor||''} onChange={ev=>onCambio(ev.target.value)}/>
      <button type="button" style={S.btnGrisSm} title="Elegir de la lista" onClick={()=>{setOtro(false);onCambio(AUTORIZAN[0])}}>Lista</button>
    </div>)
  return(
    <select style={S.input} value={AUTORIZAN.includes(String(valor||'').toUpperCase())?String(valor).toUpperCase():''} onChange={ev=>{if(ev.target.value==='__otro__'){setOtro(true);onCambio('');return}onCambio(ev.target.value)}}>
      <option value="">Elige quién autoriza…</option>
      {AUTORIZAN.map(x=><option key={x}>{x}</option>)}
      <option value="__otro__">Otro (escribir)…</option>
    </select>)
}

const MARCAS_FILTRO = ['Donaldson','Fleetguard','Baldwin','MANN-FILTER','WIX','Caterpillar (Cat)','John Deere','Genie original']
function MarcaFiltro({valor,onGuardar}){
  const[otra,setOtra]=useState(!!valor&&!MARCAS_FILTRO.includes(valor))
  return(<div style={{display:'grid',gap:6}}>
    <select style={S.inputSm} value={otra?'__otra__':(valor||'')} onChange={ev=>{const v=ev.target.value;if(v==='__otra__'){setOtra(true);return}setOtra(false);onGuardar(v)}}>
      <option value="">Elige marca…</option>
      {MARCAS_FILTRO.map(m=><option key={m} value={m}>{m}</option>)}
      <option value="__otra__">Otra marca…</option>
    </select>
    {otra&&<CampoDiferido style={S.inputSm} valor={MARCAS_FILTRO.includes(valor)?'':valor} placeholder="Escribe la marca" onGuardar={onGuardar}/>}
  </div>)
}
const tiposFiltroCon = (actual) => (actual && !TIPOS_FILTRO.includes(actual) ? [actual, ...TIPOS_FILTRO] : TIPOS_FILTRO)
// botón chico para poner N/A (horómetro descompuesto, maquinaria sin placas)
const botonNA = {border:'1px solid #ddd',background:'#fafafa',color:'#666',borderRadius:0,padding:'0 6px',fontSize:10.5,fontWeight:700,cursor:'pointer',lineHeight:'16px'}

const EQUIPO_NUEVO = {
  id:'',tipo:'',marca:'',modelo:'',serie:'',horometro:'',operador:'',ubicacion:'',
  proximoMantto:'',anio:'',motor:'',capacidad:'',alturaMaxima:'',combustible:'',placas:'',notas:'',fotoUrl:'',
  filtros:[],suministros:[],pendientes:[],mantenimientos:[],
  estadoOperativo:'Operativo',comentarioEstado:'',fueraServicioDesde:''
}

// Estado del equipo: si no se ha capturado, se toma como operativo
const fueraDeServicio=(e)=>e&&e.estadoOperativo==='Fuera de servicio'
// días transcurridos desde una fecha ISO (null si no hay o es futura)
function diasDesde(f){if(!f)return null;const d=Math.floor((Date.now()-new Date(f+'T00:00:00').getTime())/86400000);return d>=0?d:null}
// Recuadro del estado en la ficha del equipo
function EstadoFicha({e}){
  const fuera=fueraDeServicio(e)
  const color=fuera?'#c62828':'#1f8b4c'
  const dias=fuera?diasDesde(e.fueraServicioDesde):null
  return(
    <div style={{display:'flex',marginBottom:22,border:'2px solid #111',boxShadow:'4px 4px 0 #111',background:'#fff'}}>
      <div style={{flex:'0 0 64px',background:color,color:'#fff',display:'flex',alignItems:'center',justifyContent:'center',fontSize:30,fontWeight:900,borderRight:'2px solid #111'}}>{fuera?'!':'✓'}</div>
      <div style={{flex:1,padding:'14px 18px',display:'flex',flexWrap:'wrap',gap:'10px 28px',alignItems:'center'}}>
        <div style={{minWidth:180}}>
          <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:'#888'}}>ESTADO DEL EQUIPO</div>
          <div style={{fontSize:20,fontWeight:800,color,marginTop:2}}>{fuera?'Fuera de servicio':'Operativo'}</div>
          {fuera&&e.fueraServicioDesde&&<div style={{fontSize:13,color:'#555',marginTop:3}}>Desde el {fFecha(e.fueraServicioDesde)}{dias!==null?' · '+(dias===0?'hoy':dias===1?'hace 1 día':'hace '+dias+' días'):''}</div>}
        </div>
        {e.comentarioEstado&&(
          <div style={{flex:'1 1 260px',borderLeft:'3px solid '+(fuera?'#f3b6b6':'#bfe5cc'),paddingLeft:14}}>
            <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:'#888'}}>{fuera?'MOTIVO':'COMENTARIOS'}</div>
            <div style={{fontSize:15,marginTop:3,whiteSpace:'pre-wrap',color:'#222'}}>{e.comentarioEstado}</div>
          </div>
        )}
      </div>
    </div>
  )
}

const MANTTO_NUEVO = {
  mid:'',tipoMantto:'Preventivo',fecha:'',horometro:'',proximoMantto:'',descripcion:'',
  filtrosUsados:[],aceiteDetalle:'',grasaDetalle:'',realizadoPor:'',autorizadoPor:'',
  lugarRealizado:'',pdfUrl:'',costo:'',extras:[],
  filtrosManuales:[],insumos:'',observaciones:'',supervisor:'',pdfArchivo:null
}

const UBICACIONES_INICIALES = ['Patio MAQSOL','Cancún','Playa del Carmen','Tulum','Mérida','Chetumal','Cozumel','Taller','En tránsito']

const S = {
  page:{padding:'24px 28px',fontFamily:'inherit',color:'#222',flex:1,overflowY:'auto'},
  h1:{fontSize:30,fontWeight:800,margin:0,letterSpacing:'-0.02em',fontFamily:"'Montserrat',sans-serif"},
  h2:{fontSize:20,fontWeight:800,marginTop:0,fontFamily:"'Montserrat',sans-serif"},
  sub:{color:'#777',margin:'4px 0 0',fontSize:14,fontFamily:"'Montserrat',sans-serif"},
  card:{background:'#fff',border:'3px solid #111',borderRadius:0,padding:24,marginBottom:28,boxShadow:'6px 6px 0 #111'},
  btn:{background:VINO,color:'#fff',border:'none',borderRadius:0,padding:'10px 18px',fontWeight:700,cursor:'pointer',fontSize:14},
  btnSm:{background:VINO,color:'#fff',border:'none',borderRadius:0,padding:'6px 14px',fontWeight:700,cursor:'pointer',fontSize:13},
  btnGris:{background:'#e9e9e9',color:'#333',border:'none',borderRadius:0,padding:'10px 18px',fontWeight:700,cursor:'pointer',fontSize:14},
  btnGrisSm:{background:'#e9e9e9',color:'#333',border:'none',borderRadius:0,padding:'6px 14px',fontWeight:700,cursor:'pointer',fontSize:13},
  btnVerde:{background:'#1f8b4c',color:'#fff',border:'none',borderRadius:0,padding:'10px 18px',fontWeight:700,cursor:'pointer',fontSize:14},
  input:{width:'100%',padding:'11px 12px',border:'2px solid #222',borderRadius:0,fontSize:14,boxSizing:'border-box',background:'#fff'},
  inputSm:{width:'100%',padding:'8px 10px',border:'2px solid #222',borderRadius:0,fontSize:14,boxSizing:'border-box',background:'#fff'},
  label:{fontSize:12,fontWeight:700,color:'#444',marginBottom:5,display:'block',letterSpacing:'0.5px'},
  th:{textAlign:'left',padding:'12px 10px',fontSize:12,letterSpacing:0.5,color:'#fff',background:'#111',fontWeight:700,whiteSpace:'nowrap',borderRight:'1px solid #2a2a2a'},
  td:{padding:'11px 10px',borderBottom:'2px solid #f0f0f0',fontSize:14},
  equis:{background:'transparent',border:'none',color:'#c62828',fontSize:18,fontWeight:700,cursor:'pointer',lineHeight:1,padding:'2px 6px',borderRadius:0},
  modalBg:{position:'fixed',inset:0,background:'rgba(0,0,0,.55)',display:'flex',alignItems:'flex-start',justifyContent:'center',padding:30,overflowY:'auto',zIndex:999},
  modal:{background:'#fff',border:'3px solid #111',borderRadius:0,boxShadow:'8px 8px 0 #111',padding:26,width:'100%',maxWidth:920},
  grid2:{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:14,marginBottom:14},
  grid3:{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:14,marginBottom:14},
  grid4:{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:14,marginBottom:14},
  check:{display:'flex',alignItems:'center',gap:8,fontSize:14,cursor:'pointer',padding:'4px 0'}
}

function diasPara(f){if(!f)return null;const h=new Date();h.setHours(0,0,0,0);return Math.round((new Date(f+'T00:00:00')-h)/86400000)}
function fFecha(f){return f?new Date(f+'T00:00:00').toLocaleDateString('es-MX',{day:'2-digit',month:'2-digit',year:'numeric'}):'—'}
function uid(){return 'x'+Date.now()+Math.random().toString(36).slice(2,6)}

// Sección de la ficha que se puede minimizar (se recuerda en este navegador)
// orden de las secciones de la ficha: cada quien lo acomoda con ▲ ▼ (se guarda en este navegador)
const SECCIONES=['info','filtros','suministros','foto','notas','pendientes','historial']
const CLAVE_ORDEN='eq_sec_orden'
function leerOrden(){
  try{const o=JSON.parse(localStorage.getItem(CLAVE_ORDEN)||'[]');if(Array.isArray(o))return[...o.filter(x=>SECCIONES.includes(x)),...SECCIONES.filter(x=>!o.includes(x))]}catch{/* sin orden guardado */}
  return SECCIONES
}
const btnMover={width:30,height:34,padding:0,display:'inline-flex',alignItems:'center',justifyContent:'center',background:'#fff',color:'#111',border:'2px solid #111',borderRadius:0,boxShadow:'0 3px 0 #111',cursor:'pointer'}

// celdas un poco más compactas en la tabla de equipos (para que quepa el botón "+ Mantto")
const TD={...S.td,padding:'10px 7px'}
const TH={...S.th,padding:'12px 7px',whiteSpace:'normal',lineHeight:1.25}

function Tarjeta({id,children,orden,onSubir,onBajar}){
  const clave="eq_sec_min_"+id
  const[min,setMin]=useState(()=>{try{return localStorage.getItem(clave)==="1"}catch{return false}})
  const cambiar=()=>setMin(m=>{const n=!m;try{localStorage.setItem(clave,n?"1":"0")}catch{/* sin almacenamiento */};return n})
  return(
    <div className={min?"tarjeta-min":""} style={{...S.card,position:"relative",paddingRight:onSubir||onBajar?140:66,order:orden,...(min?{paddingBottom:14,marginBottom:20}:{})}}>
      <button type="button" className="btn-reducir" onClick={cambiar} title={min?"Mostrar sección":"Minimizar sección"} aria-label={min?"Mostrar sección":"Minimizar sección"} aria-expanded={!min}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{transform:min?"rotate(180deg)":"none",transition:"transform .2s"}}><path d="m6 15 6-6 6 6"/></svg>
      </button>
      {children}
      {(onSubir||onBajar)&&(
        <span className="sec-mover" style={{position:'absolute',top:14,right:58,display:'inline-flex',gap:6}}>
          <button type="button" onClick={onSubir} disabled={!onSubir} title="Subir esta sección" aria-label="Subir sección" style={{...btnMover,opacity:onSubir?1:.3,cursor:onSubir?'pointer':'default'}}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 15 6-6 6 6"/></svg></button>
          <button type="button" onClick={onBajar} disabled={!onBajar} title="Bajar esta sección" aria-label="Bajar sección" style={{...btnMover,opacity:onBajar?1:.3,cursor:onBajar?'pointer':'default'}}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>
        </span>
      )}
    </div>
  )
}

function comprimirImagen(file,maxAncho=800){
  return new Promise((resolve)=>{
    const reader=new FileReader()
    reader.onload=(ev)=>{
      const img=new Image()
      img.onload=()=>{
        const canvas=document.createElement('canvas')
        let w=img.width,h=img.height
        if(w>maxAncho){h=Math.round(h*(maxAncho/w));w=maxAncho}
        canvas.width=w;canvas.height=h
        canvas.getContext('2d').drawImage(img,0,0,w,h)
        resolve(canvas.toDataURL('image/jpeg',0.7))
      }
      img.src=ev.target.result
    }
    reader.readAsDataURL(file)
  })
}

function Semaforo({fecha}){
  const d=diasPara(fecha)
  if(d===null)return <span style={{color:'#999'}}>Sin fecha</span>
  let color='#1f8b4c',texto='Faltan '+d+' d'
  if(d<0){color='#c62828';texto='Vencido '+Math.abs(d)+' d'} else if(d<=15){color='#c98a00'}
  return(<span style={{display:'inline-flex',flexDirection:'column',alignItems:'center',gap:3}}><span style={{display:'inline-flex',alignItems:'center',gap:6,whiteSpace:'nowrap'}}><span style={{width:9,height:9,borderRadius:'50%',background:color,display:'inline-block'}}/><span>{fFecha(fecha)}</span></span><span style={{color,fontSize:12,fontWeight:700,whiteSpace:'nowrap'}}>{texto}</span></span>)
}

// Caja del próximo mantenimiento en la ficha: fecha grande y chip de color según lo que falta
// color y texto según los días que faltan (rojo vencido, amarillo ≤15 días, verde)
function colorProx(d){
  return d===null?{c:'#888',bg:'#f6f6f6',txt:'Sin fecha programada'}
    :d<0?{c:'#c62828',bg:'#fdecec',txt:'Vencido hace '+Math.abs(d)+(Math.abs(d)===1?' día':' días')}
    :d===0?{c:'#c98a00',bg:'#fff6df',txt:'Es hoy'}
    :d<=15?{c:'#c98a00',bg:'#fff6df',txt:'Faltan '+d+(d===1?' día':' días')}
    :{c:'#1f8b4c',bg:'#eaf7ef',txt:'Faltan '+d+' días'}
}
function ProximoMantto({fecha}){
  const t=colorProx(diasPara(fecha))
  return(
    <div style={{marginTop:20,paddingTop:18,borderTop:'1px solid #e6e6e6'}}>
      <div style={{display:'flex',alignItems:'center',gap:16,flexWrap:'wrap',padding:'14px 18px',background:t.bg,borderLeft:'5px solid '+t.c}}>
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={t.c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0}}><rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/></svg>
        <div style={{flex:1,minWidth:160}}>
          <div style={{fontSize:11.5,fontWeight:800,letterSpacing:1,color:'#666',marginBottom:3}}>PRÓXIMO MANTENIMIENTO</div>
          <div style={{fontSize:20,fontWeight:800,color:'#111'}}>{fecha?fFecha(fecha):'—'}</div>
        </div>
        <span style={{fontSize:13,fontWeight:800,color:'#fff',background:t.c,padding:'6px 12px',whiteSpace:'nowrap'}}>{t.txt}</span>
      </div>
    </div>
  )
}

// Lista de arriba: los 3 mantenimientos más cercanos; si hay más, "Ver todos" abre una ventana grande
function ProximosMantenimientos({equipos,onAbrir,onMantto}){
  const[verTodos,setVerTodos]=useState(false)
  const lista=equipos.filter(e=>e.proximoMantto).map(e=>({e,d:diasPara(e.proximoMantto)})).sort((a,b)=>a.e.proximoMantto.localeCompare(b.e.proximoMantto))
  const nVencidos=lista.filter(x=>x.d<0).length
  const tabla=(filas,grande)=>(
    <table className="tabla-centrada" style={{width:'100%',borderCollapse:'collapse',minWidth:grande?640:560}}>
      <thead><tr><th style={S.th}>EQUIPO</th><th style={S.th}>SERIE</th><th style={S.th}>ÚLTIMO OPERADOR</th><th style={S.th}>FECHA</th><th style={S.th}>ESTADO</th>{onMantto&&<th style={S.th}></th>}</tr></thead>
      <tbody>{filas.map(({e,d})=>{const t=colorProx(d);return(
        <tr key={e.id} style={{cursor:'pointer'}} title="Abrir la ficha del equipo" onClick={()=>{setVerTodos(false);onAbrir(e)}}>
          <td style={{...S.td,fontWeight:700,padding:grande?'14px 16px':'10px 14px'}}>{e.tipo}<div style={{fontWeight:400,color:'#777',fontSize:12}}>{[e.marca,e.modelo].filter(Boolean).join(' ')}</div></td>
          <td style={{...S.td,padding:grande?'14px 16px':'10px 14px',color:'#0b3d91',fontWeight:700}}>{e.serie||'—'}</td>
          <td style={{...S.td,padding:grande?'14px 16px':'10px 14px'}}>{e.operador||'—'}</td>
          <td style={{...S.td,padding:grande?'14px 16px':'10px 14px',fontWeight:800,whiteSpace:'nowrap'}}>{fFecha(e.proximoMantto)}</td>
          <td style={{...S.td,padding:grande?'14px 16px':'10px 14px'}}><span style={{display:'inline-block',fontSize:12,fontWeight:800,color:'#fff',background:t.c,padding:'4px 10px',whiteSpace:'nowrap'}}>{t.txt}</span></td>
          {onMantto&&<td style={{...S.td,padding:grande?'14px 16px':'10px 14px'}} onClick={ev=>ev.stopPropagation()}>
            <button className="btn-sys btn-verde" style={{...S.btnVerde,padding:'7px 12px',fontSize:12.5,whiteSpace:'nowrap',display:'inline-flex',alignItems:'center',gap:5}} title="Ya se hizo: registra el mantenimiento y pon la nueva fecha" onClick={()=>{setVerTodos(false);onMantto(e)}}><IconoMas />Agregar mantto</button>
          </td>}
        </tr>)})}</tbody>
    </table>
  )
  return(
    <div style={S.card}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',marginBottom:12}}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
          <div>
            <h2 style={{fontSize:18,fontWeight:800,margin:0}}>Próximos mantenimientos</h2>
            <p style={{color:'#777',fontSize:12.5,margin:'2px 0 0'}}>{lista.length?(lista.length===1?'1 equipo con fecha':lista.length+' equipos con fecha')+(nVencidos?' · ':''):'Ningún equipo tiene fecha de próximo mantenimiento.'}{nVencidos>0&&<b style={{color:'#c62828'}}>{nVencidos} vencido{nVencidos>1?'s':''}</b>}</p>
          </div>
        </div>
        {lista.length>3&&<button className="btn-sys" style={S.btnGris} onClick={()=>setVerTodos(true)}>Ver todos ({lista.length})</button>}
      </div>
      {lista.length>0&&<div style={{overflowX:'auto',border:'2px solid #111'}}>{tabla(lista.slice(0,3),false)}</div>}
      {verTodos&&(<div style={S.modalBg} onClick={()=>setVerTodos(false)}><div style={{...S.modal,maxWidth:1000,width:'94vw'}} onClick={ev=>ev.stopPropagation()}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,marginBottom:14}}>
          <div><h2 style={{fontSize:22,fontWeight:800,margin:'0 0 4px'}}>Próximos mantenimientos</h2><p style={{color:'#777',fontSize:14,margin:0}}>Todos los equipos con fecha, del más cercano al más lejano. Clic en un equipo para abrir su ficha.</p></div>
          <button className="btn-sys" style={S.btnGris} onClick={()=>setVerTodos(false)}>Cerrar</button>
        </div>
        <div style={{overflow:'auto',maxHeight:'68vh',border:'2px solid #111'}}>{tabla(lista,true)}</div>
      </div></div>)}
    </div>
  )
}

// último mantenimiento de un tipo (Preventivo / Correctivo)
function ultimoDeTipo(eq,tipo){
  const l=(Array.isArray(eq.mantenimientos)?eq.mantenimientos:[]).filter(m=>(m.tipoMantto||'Preventivo')===tipo)
  return l.length?l.slice().sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''))[0]:null
}
function BadgeMantto({tipo}){
  if(!tipo)return <span style={{color:'#bbb'}}>—</span>
  const prev=tipo==='Preventivo'
  // preventivo en verde, correctivo en amarillo
  return <span style={{background:prev?'#e8f5e9':'#fff4c2',color:prev?'#2e7d32':'#8a6100',padding:'3px 10px',borderRadius:20,fontSize:12,fontWeight:700,whiteSpace:'nowrap'}}>{tipo}</span>
}

// observaciones del equipo: antes era un solo texto (notas); ahora es una lista con fecha.
// La nota vieja aparece como la primera de la lista y se migra en cuanto se toca algo.
const notasDe=(a)=>(a.notasLista&&a.notasLista.length)?a.notasLista:(a.notas?[{id:'nota-anterior',texto:a.notas,fecha:''}]:[])

function NotasEquipo({lista,onCambiar}){
  const[nueva,setNueva]=useState('')
  const[editando,setEditando]=useState(null)   // {id, texto}
  const hoy=()=>new Date().toISOString().slice(0,10)
  const agregar=()=>{const t=nueva.trim();if(!t)return;onCambiar([{id:uid(),texto:t,fecha:hoy()},...lista]);setNueva('')}
  const guardarEdicion=()=>{const t=editando.texto.trim();if(!t)return;onCambiar(lista.map(n=>n.id===editando.id?{...n,texto:t,editada:hoy()}:n));setEditando(null)}
  const chico={...S.btnGris,padding:'6px 12px',fontSize:13}
  return(<>
    <h2 style={S.h2}>Notas y observaciones del equipo</h2>
    <div style={{display:'flex',gap:10,alignItems:'flex-start',marginBottom:6}}>
      <textarea style={{...S.input,minHeight:60,resize:'vertical',flex:1}} value={nueva} placeholder="Nueva observación de la máquina..." onChange={ev=>setNueva(ev.target.value)} onKeyDown={ev=>{if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey))agregar()}}/>
      <button className="btn-sys" style={S.btn} onClick={agregar}>Agregar</button>
    </div>
    {lista.length===0?<div style={{color:'#999',fontSize:14}}>Sin observaciones.</div>:lista.map(n=>(
      <div key={n.id} style={{borderTop:'1px solid #eee',padding:'10px 0',display:'flex',gap:12,alignItems:'flex-start'}}>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:12,color:'#999',marginBottom:3}}>{n.fecha?fFecha(n.fecha):'Nota anterior'}{n.editada?' · editada '+fFecha(n.editada):''}</div>
          {editando&&editando.id===n.id?(<>
            <textarea autoFocus style={{...S.input,minHeight:60,resize:'vertical'}} value={editando.texto} onChange={ev=>setEditando({...editando,texto:ev.target.value})}/>
            <div style={{display:'flex',gap:8,marginTop:6}}><button className="btn-sys" style={{...S.btn,padding:'6px 14px',fontSize:13}} onClick={guardarEdicion}>Guardar</button><button style={chico} onClick={()=>setEditando(null)}>Cancelar</button></div>
          </>):<div style={{whiteSpace:'pre-wrap',fontSize:14.5}}>{n.texto}</div>}
        </div>
        {!(editando&&editando.id===n.id)&&<div style={{display:'flex',gap:6,alignItems:'center',flexShrink:0}}>
          <button style={chico} onClick={()=>setEditando({id:n.id,texto:n.texto})}>Editar</button>
          <DeleteButton size="sm" title="Eliminar observación" onConfirm={()=>onCambiar(lista.filter(x=>x.id!==n.id))}/>
        </div>}
      </div>
    ))}
  </>)
}

// dato de la ficha (etiqueta + valor); fuera del render para que React no lo recree en cada pintada
function Dato({etiqueta,valor}){return(<div style={{marginBottom:14}}><div style={S.label}>{etiqueta}</div><div style={{fontSize:15}}>{valor||<span style={{color:'#bbb'}}>—</span>}</div></div>)}

// migrar filtros viejos (strings) al formato nuevo (array)
function migrarEquipo(eq){
  if(eq.filtros && Array.isArray(eq.filtros)) return eq
  const filtros=[]
  const viejos=[['filtroAceite','Aceite'],['filtroAire','Aire'],['filtroCombustible','Combustible'],['filtroHidraulico','Hidráulico'],['filtroOtros','Otro']]
  viejos.forEach(([key,tipo])=>{ if(eq[key]) filtros.push({id:uid(),tipo,marca:'',parte:eq[key]}) })
  const copia={...eq,filtros,suministros:eq.suministros||[],pendientes:eq.pendientes||[]}
  viejos.forEach(([key])=>delete copia[key])
  // migrar mantenimientos al nuevo formato de filtrosUsados
  if(copia.mantenimientos){
    copia.mantenimientos=copia.mantenimientos.map(m=>{
      if(m.filtrosUsados) return m
      const fu=[]
      if(m.filtrosAceite) fu.push('Aceite')
      if(m.filtrosAire) fu.push('Aire')
      if(m.filtroCombustible) fu.push('Combustible')
      if(m.filtroHidraulico) fu.push('Hidráulico')
      if(m.filtroOtros) fu.push('Otro')
      return {...m,filtrosUsados:fu}
    })
  }
  return copia
}

export default function EquiposInternos(){
  const{registros:equiposRaw,loading:cargandoEquipos,guardar:guardarEquipoRow,eliminar:eliminarEquipoRow}=useSharedTable('equipos_internos')
  const equipos=equiposRaw.map(migrarEquipo)
  // los operadores son los colaboradores de Asistencias: una sola lista para todo el sistema
  const[colaboradores,guardarColaboradores]=useListaCompartida('colaboradores')
  const operadores=colaboradores.filter(c=>!c.baja).map(c=>c.nombre).sort((a,b)=>a.localeCompare(b,'es'))
  const{valores:tiposRaw,agregar:agregarTipoCat,quitar:quitarTipoCat}=useCatalogo('tipos_equipo')
  const tipos=tiposRaw.length?tiposRaw:TIPOS_INICIALES
  const{valores:ubicacionesRaw,agregar:agregarUbicacionCat}=useCatalogo('ubicaciones')
  const ubicaciones=ubicacionesRaw.length?ubicacionesRaw:UBICACIONES_INICIALES
  const[vista,setVista]=useState('lista')
  const[activoId,setActivoId]=useState(null)
  const[modal,setModal]=useState(false)
  const[modalQr,setModalQr]=useState(false)
  const[verFoto,setVerFoto]=useState(false)
  const[subiendoPdf,setSubiendoPdf]=useState(false)
  const[visorPdf,setVisorPdf]=useState(null) // {url,nombre,tipo}

  // Reporte firmado del mantenimiento: se sube al bucket "archivos" (carpeta mantenimientos)
  async function subirPdfMantto(ev,eq){
    const file=ev.target.files[0];ev.target.value='';if(!file)return
    if(file.size>15*1024*1024)return alert('El archivo pesa más de 15 MB.')
    setSubiendoPdf(true)
    const ext=(file.name.split('.').pop()||'pdf').toLowerCase().replace(/[^a-z0-9]/g,'')
    const base=String(eq.serie||eq.id||'equipo').replace(/[^a-zA-Z0-9_-]/g,'_')
    const path=`mantenimientos/${base}-${mForm.mid}-${Date.now()}.${ext}`
    const{error}=await supabase.storage.from('archivos').upload(path,file,{contentType:file.type||'application/pdf'})
    setSubiendoPdf(false)
    if(error)return alert('No se pudo subir el reporte: '+error.message)
    setMForm(f=>({...f,pdfArchivo:{path,nombre:file.name,tipo:file.type||'application/pdf'}}))
  }
  async function verPdfMantto(a){
    if(!a?.path)return
    const{data,error}=await supabase.storage.from('archivos').createSignedUrl(a.path,3600)
    if(error||!data?.signedUrl)return alert('No se pudo abrir el reporte.')
    setVisorPdf({url:data.signedUrl,nombre:a.nombre||'Reporte',tipo:a.tipo||''})
  }
  const[form,setForm]=useState(EQUIPO_NUEVO)
  const[modoNuevoOperador,setModoNuevoOperador]=useState(false)
  const[nuevoOperador,setNuevoOperador]=useState('')
  const[modoNuevaUbicacion,setModoNuevaUbicacion]=useState(false)
  const[nuevaUbicacion,setNuevaUbicacion]=useState('')
  const[modoNuevoTipoForm,setModoNuevoTipoForm]=useState(false)
  const[nuevoTipoForm,setNuevoTipoForm]=useState('')
  const[modoNuevoTipoFiltro,setModoNuevoTipoFiltro]=useState(false)
  const[nuevoTipoFiltro,setNuevoTipoFiltro]=useState('')
  const[busqueda,setBusqueda]=useState('')
  const[fTipo,setFTipo]=useState('')
  const[modalMantto,setModalMantto]=useState(false)
  const[ordenSec,setOrdenSec]=useState(leerOrden)
  function moverSec(id,paso){
    setOrdenSec(o=>{const i=o.indexOf(id),j=i+paso;if(i<0||j<0||j>=o.length)return o;const n=[...o];[n[i],n[j]]=[n[j],n[i]];try{localStorage.setItem(CLAVE_ORDEN,JSON.stringify(n))}catch{/* sin almacenamiento */};return n})
  }
  // props de cada sección: su lugar y sus flechas
  const sec=(id)=>{const i=ordenSec.indexOf(id);return{id,orden:i,onSubir:i>0?()=>moverSec(id,-1):undefined,onBajar:i<ordenSec.length-1?()=>moverSec(id,1):undefined}}
  // alta rápida desde la tabla: al cerrar el mantenimiento (guardado o cancelado) se regresa a la lista
  const[manttoRapido,setManttoRapido]=useState(false)
  const[mForm,setMForm]=useState(MANTTO_NUEVO)
  const[verMantto,setVerMantto]=useState(null)
  const[filtroTipoM,setFiltroTipoM]=useState('')
  const[filtroDesde,setFiltroDesde]=useState('')
  const[filtroHasta,setFiltroHasta]=useState('')
  // "Descargar ficha" desde la lista: primero se elige el equipo
  const[elegirFicha,setElegirFicha]=useState(false)
  // Filtros: en la ficha se ven solo para leer; se editan con "Editar filtros" (guarda el id del equipo en edición)
  const[editFiltrosId,setEditFiltrosId]=useState(null)
  const[fichaId,setFichaId]=useState('')

  // Mientras hay guardados en camino, cada cambio nuevo parte de lo ÚLTIMO que se mandó
  // (no de lo que había en pantalla), para que dos cambios seguidos no se pisen.
  const ultimoEnviado=useRef({})
  const enVuelo=useRef(0)
  async function guardarRapido(id,datos){
    ultimoEnviado.current[id]=datos;enVuelo.current++
    try{await guardarEquipoRow(id,datos)}finally{enVuelo.current--;if(enVuelo.current===0)ultimoEnviado.current={}}
  }
  function actual(){return ultimoEnviado.current[activoId]||getActivo()}
  function actualizarCampo(c,v){const a=actual();if(!a)return;guardarRapido(a.id,{...a,[c]:v})}
  // Cambiar el estado desde la tabla (sin abrir la ficha); al ponerlo fuera de servicio pide el motivo
  function cambiarEstadoTabla(e,valor){
    const base=ultimoEnviado.current[e.id]||e
    if(valor===(base.estadoOperativo||'Operativo'))return
    if(valor==='Fuera de servicio'){
      const motivo=window.prompt('¿Por qué está fuera de servicio? (puedes dejarlo vacío)',base.comentarioEstado||'')
      if(motivo===null)return
      guardarRapido(e.id,{...base,estadoOperativo:valor,fueraServicioDesde:new Date().toISOString().slice(0,10),comentarioEstado:motivo.trim()})
    }else{
      guardarRapido(e.id,{...base,estadoOperativo:'Operativo',fueraServicioDesde:''})
    }
  }
  function editarComentarioTabla(e){
    const base=ultimoEnviado.current[e.id]||e
    const t=window.prompt('Comentarios del estado:',base.comentarioEstado||'')
    if(t===null)return
    guardarRapido(e.id,{...base,comentarioEstado:t.trim()})
  }
  function actualizarCampos(cambios){const a=actual();if(!a)return;guardarRapido(a.id,{...a,...cambios})}
  function getActivo(){return equipos.find(e=>e.id===activoId)}

  // --- equipo CRUD ---
  function abrirNuevo(){setForm({...EQUIPO_NUEVO,id:'EQ-'+Date.now()});setModoNuevoOperador(false);setModoNuevoTipoForm(false);setModoNuevaUbicacion(false);setNuevoOperador('');setNuevoTipoForm('');setModal(true)}
  function abrirEditar(eq){setForm({...EQUIPO_NUEVO,...eq});setModoNuevoOperador(false);setModoNuevoTipoForm(false);setModoNuevaUbicacion(false);setModal(true)}
  async function guardarForm(){
    if(!form.tipo.trim()){alert('Selecciona el tipo de equipo.');return}
    const existe=equipos.some(e=>e.id===form.id)
    const merged=existe?{...equipos.find(e=>e.id===form.id),...form}:form
    const ok=await guardarEquipoRow(form.id,merged)
    if(!ok)return
    setModal(false)
    if(!existe){setActivoId(form.id);setVista('ficha')}
  }
  async function eliminarEquipo(eq){
    await eliminarEquipoRow(eq.id);setVista('lista')
  }
  function agregarOperador(){const n=nuevoOperador.trim();if(!n)return;if(!colaboradores.some(c=>(c.nombre||'').trim().toLowerCase()===n.toLowerCase()))guardarColaboradores([...colaboradores,{id:String(Date.now()),nombre:n,puesto:'Operador',baja:false}]);setForm({...form,operador:n});setNuevoOperador('');setModoNuevoOperador(false)}
  function agregarUbicacion(){const n=nuevaUbicacion.trim();if(!n)return;agregarUbicacionCat(n);setForm({...form,ubicacion:n});setNuevaUbicacion('');setModoNuevaUbicacion(false)}
  function cambiarUbicacion(v){if(v==='__nueva__'){setModoNuevaUbicacion(true);return};setModoNuevaUbicacion(false);setForm({...form,ubicacion:v})}
  function cambiarOperador(v){if(v==='__nuevo__'){setModoNuevoOperador(true);return};setModoNuevoOperador(false);setForm({...form,operador:v})}
  function agregarTipoDesdeForm(){const n=nuevoTipoForm.trim();if(!n)return;agregarTipoCat(n);setForm({...form,tipo:n});setNuevoTipoForm('');setModoNuevoTipoForm(false)}
  function cambiarTipoForm(v){if(v==='__nuevo__'){setModoNuevoTipoForm(true);return};setModoNuevoTipoForm(false);setForm({...form,tipo:v})}
  function agregarTipoDesdeFiltro(){const n=nuevoTipoFiltro.trim();if(!n)return;agregarTipoCat(n);setFTipo(n);setNuevoTipoFiltro('');setModoNuevoTipoFiltro(false)}
  function eliminarTipo(){
    if(!fTipo)return;const u=equipos.filter(e=>e.tipo===fTipo).length
    if(u>0){alert('No se puede quitar "'+fTipo+'" porque hay '+u+' equipo(s) usándolo.');return}
    if(!confirm('¿Quitar "'+fTipo+'"?'))return;quitarTipoCat(fTipo);setFTipo('')
  }

  // --- filtros multi-marca ---
  function agregarFiltro(){const a=actual();if(!a)return;actualizarCampo('filtros',[...(a.filtros||[]),{id:uid(),tipo:'',marca:'',parte:''}])}
  function editarFiltro(fid,campo,valor){const a=actual();if(!a)return;actualizarCampo('filtros',(a.filtros||[]).map(f=>f.id===fid?{...f,[campo]:valor}:f))}
  function quitarFiltro(fid){const a=actual();if(!a)return;actualizarCampo('filtros',(a.filtros||[]).filter(f=>f.id!==fid))}

  // --- suministros ---
  function agregarSuministro(){const a=actual();if(!a)return;actualizarCampo('suministros',[...(a.suministros||[]),{id:uid(),nombre:'',cantidad:'',especificacion:''}])}
  function editarSuministro(sid,campo,valor){const a=actual();if(!a)return;actualizarCampo('suministros',(a.suministros||[]).map(s=>s.id===sid?{...s,[campo]:valor}:s))}
  function quitarSuministro(sid){const a=actual();if(!a)return;actualizarCampo('suministros',(a.suministros||[]).filter(s=>s.id!==sid))}

  // --- pendientes ---
  function agregarPendiente(){const a=actual();if(!a)return;const txt=prompt('Escribe el pendiente:');if(!txt||!txt.trim())return;actualizarCampo('pendientes',[...(a.pendientes||[]),{id:uid(),texto:txt.trim(),hecho:false}])}
  function togglePendiente(pid){const a=actual();if(!a)return;actualizarCampo('pendientes',(a.pendientes||[]).map(p=>p.id===pid?{...p,hecho:!p.hecho}:p))}
  function quitarPendiente(pid){const a=actual();if(!a)return;actualizarCampo('pendientes',(a.pendientes||[]).filter(p=>p.id!==pid))}

  // --- mantenimientos ---
  function abrirNuevoMantto(){setMForm({...MANTTO_NUEVO,mid:'M-'+Date.now(),fecha:new Date().toISOString().slice(0,10),filtrosUsados:[],aceites:[aceiteNuevo()],autorizadoPor:AUTORIZAN[0]});setModalMantto(true)}
  function guardarMantto(){
    if(!mForm.fecha&&!mForm.horometro){alert('Llena al menos la fecha o el horómetro.');return}
    const eq=getActivo();if(!eq)return
    const manttos=Array.isArray(eq.mantenimientos)?eq.mantenimientos:[]
    const existe=manttos.some(m=>m.mid===mForm.mid)
    // todo el texto del mantenimiento se guarda en MAYÚSCULAS
    const M=(v)=>typeof v==='string'?v.toUpperCase():v
    const reg={...mForm}
    ;['descripcion','aceiteDetalle','grasaDetalle','realizadoPor','autorizadoPor','lugarRealizado','insumos','observaciones','supervisor','horometro'].forEach(k=>{reg[k]=M(reg[k])})
    reg.aceites=(reg.aceites||[]).filter(a=>a.tipo).map(a=>({...a,donde:M(a.donde),tipo:M(a.tipo),cantidad:M(a.cantidad)}))
    reg.aceiteDetalle=textoAceites(reg.aceites)
    reg.filtrosManuales=(reg.filtrosManuales||[]).map(x=>({...x,tipo:M(x.tipo),marca:M(x.marca),parte:M(x.parte)}))
    reg.extras=(reg.extras||[]).map(x=>({...x,nombre:M(x.nombre),valor:M(x.valor)}))
    const nuevos=existe?manttos.map(m=>m.mid===mForm.mid?reg:m):[...manttos,reg]
    const updates={mantenimientos:nuevos}
    if(mForm.proximoMantto)updates.proximoMantto=mForm.proximoMantto
    guardarEquipoRow(eq.id,{...eq,...updates}).then(ok=>{if(ok)avisarMantto(eq.id,reg.mid,!existe)});cerrarMantto()
  }
  // aviso al grupo de los jefes en Telegram (si falla no pasa nada: el mantenimiento ya quedó guardado)
  async function avisarMantto(equipoId,mid,nuevo){
    try{
      const token=await tokenFresco()
      await fetch('/api/avisar-jefes',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({tipo:'mantto',equipoId,mid,nuevo})})
    }catch{/* sin conexión: no se avisa */}
  }
  function cerrarMantto(){setModalMantto(false);if(manttoRapido){setManttoRapido(false);setVista('lista')}}
  function altaRapidaMantto(e,ev){ev?.stopPropagation();setActivoId(e.id);setVista('ficha');setManttoRapido(true);abrirNuevoMantto()}
  function editarMantto(m){setMForm({...MANTTO_NUEVO,...m,filtrosUsados:m.filtrosUsados||[],aceites:aceitesDe(m)});setModalMantto(true)}
  function eliminarMantto(mid){
    const eq=getActivo();if(!eq)return
    guardarEquipoRow(eq.id,{...eq,mantenimientos:(eq.mantenimientos||[]).filter(m=>m.mid!==mid)});setVerMantto(null)
  }
  function toggleFiltroMantto(fid){
    const lista=mForm.filtrosUsados||[]
    setMForm({...mForm,filtrosUsados:lista.includes(fid)?lista.filter(x=>x!==fid):[...lista,fid]})
  }
  function agregarExtra(){setMForm({...mForm,extras:[...mForm.extras,{nombre:'',valor:''}]})}
  function editarExtra(i,c,v){const cp=[...mForm.extras];cp[i]={...cp[i],[c]:v};setMForm({...mForm,extras:cp})}
  function quitarExtra(i){setMForm({...mForm,extras:mForm.extras.filter((_,idx)=>idx!==i)})}

  function manttosFiltrados(eq){
    return(Array.isArray(eq.mantenimientos)?eq.mantenimientos:[]).filter(m=>{
      if(filtroTipoM&&m.tipoMantto!==filtroTipoM)return false
      if(filtroDesde&&m.fecha<filtroDesde)return false
      if(filtroHasta&&m.fecha>filtroHasta)return false
      return true
    }).sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''))
  }

  function descargarExcel(eq){
    const l=manttosFiltrados(eq)
    const columnas=['Fecha','Horómetro','Tipo','Descripción','Realizado por','Supervisor','Autorizado por','Lugar','Próx. Mantto']
    const filas=l.map(m=>[fFecha(m.fecha),m.horometro,m.tipoMantto,m.descripcion,m.realizadoPor,m.supervisor||'',m.autorizadoPor,m.lugarRealizado,fFecha(m.proximoMantto)])
    descargarExcelBonito({
      titulo:'Historial de Mantenimientos',
      subtitulo:[eq.tipo,eq.marca,eq.modelo].filter(Boolean).join(' ')+(eq.serie?' \u00B7 Serie '+eq.serie:''),
      columnas,filas,
      nombreArchivo:nombreArchivoFecha('MANTTO-'+(eq.serie||eq.tipo||'EQUIPO').toString().toUpperCase().replace(/[^A-Z0-9]/g,''))
    })
  }
  function descargarPDF(eq){
    const l=manttosFiltrados(eq)
    const filas=l.map(m=>`<tr><td>${fFecha(m.fecha)}</td><td class="r">${esc(m.horometro||'—')}</td><td>${esc(m.tipoMantto)}</td><td>${esc(m.descripcion||'')}</td><td>${esc(m.realizadoPor||'')}</td><td>${esc(m.autorizadoPor||'')}</td><td>${esc(m.lugarRealizado||'')}</td></tr>`).join('')
    abrirDocPDF({
      nombre:'Historial '+(eq.serie||eq.tipo||''),
      cuerpo:`${encabezadoDoc('Historial de Mantenimientos',[`${eq.tipo||''} ${eq.marca||''} ${eq.modelo||''}`.trim()+' — Serie: '+(eq.serie||'s/n'),'Generado: '+hoyMX()])}
      <table><thead><tr><th>Fecha</th><th class="r">Hrm</th><th>Tipo</th><th>Descripción</th><th>Realizó</th><th>Autorizó</th><th>Lugar</th></tr></thead>
      <tbody>${filas||'<tr><td colspan="7" class="c">Sin mantenimientos registrados.</td></tr>'}</tbody></table>
      ${pieDoc()}`
    })
  }

  const [favs,setFavs]=useState(()=>{try{return new Set(JSON.parse(localStorage.getItem('eq_int_favs'))||[])}catch{return new Set()}})
  function toggleFav(id,ev){
    ev.stopPropagation()
    setFavs(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);try{localStorage.setItem('eq_int_favs',JSON.stringify([...n]))}catch{};return n})
  }

  const filtrados=[...equipos.filter(e=>{
    const t=(e.tipo+' '+e.marca+' '+e.modelo+' '+e.serie).toLowerCase()
    return t.includes(busqueda.toLowerCase())&&(!fTipo||e.tipo===fTipo)
  })].sort((a,b)=>(favs.has(b.id)?1:0)-(favs.has(a.id)?1:0))
  function exportarLista(){
    const columnas=['Equipo','Marca','Modelo','Serie','Horómetro','Último operador','Ubicación','Estado','Comentarios del estado','Próx. Mantto']
    const filas=filtrados.map(e=>[e.tipo,e.marca,e.modelo,e.serie,conHoras(e.horometro),e.operador||'Sin operador',e.ubicacion,fueraDeServicio(e)?'Fuera de servicio'+(e.fueraServicioDesde?' desde '+fFecha(e.fueraServicioDesde):''):'Operativo',e.comentarioEstado||'',fFecha(e.proximoMantto)])
    descargarExcelBonito({
      titulo:'Equipos Internos',
      subtitulo:'Maquinaria propiedad de MAQSOL \u00B7 '+filtrados.length+' equipos',
      columnas,filas,
      nombreArchivo:nombreArchivoFecha('EQ-INTERNOS')
    })
  }

  const activo=equipos.find(e=>e.id===activoId)

  const modalEquipo=modal&&(<div style={S.modalBg} onClick={()=>setModal(false)}><div style={S.modal} onClick={ev=>ev.stopPropagation()}>
        <h2 style={{fontSize:22,fontWeight:800,margin:0}}>{equipos.some(e=>e.id===form.id)?'Editar datos generales':'Nuevo equipo'}</h2>
        <p style={{color:'#888',fontSize:13,margin:'4px 0 18px'}}>Datos básicos. Filtros, suministros, pendientes y mantto se capturan en la ficha.</p>
        <div style={S.grid3}>
          <div><label style={S.label}>TIPO DE EQUIPO</label>
            {modoNuevoTipoForm?(<div style={{display:'flex',gap:8}}><input style={S.input} autoFocus placeholder="Ej. Excavadora" value={nuevoTipoForm} onChange={ev=>setNuevoTipoForm(ev.target.value)}/><button className="btn-sys" style={S.btnVerde} onClick={agregarTipoDesdeForm}>Guardar</button><button className="btn-sys" style={S.btnGris} onClick={()=>setModoNuevoTipoForm(false)}>✕</button></div>)
            :(<select style={S.input} value={form.tipo} onChange={ev=>cambiarTipoForm(ev.target.value)}><option value="">Selecciona un tipo</option>{tipos.map(t=><option key={t}>{t}</option>)}<option value="__nuevo__">+ Agregar tipo nuevo</option></select>)}
          </div>
          <div><label style={S.label}>MARCA</label><input style={S.input} value={form.marca} onChange={ev=>setForm({...form,marca:ev.target.value})}/></div>
          <div><label style={S.label}>MODELO</label><input style={S.input} value={form.modelo} onChange={ev=>setForm({...form,modelo:ev.target.value})}/></div>
        </div>
        <div style={S.grid4}>
          <div><label style={S.label}>SERIE</label><input style={S.input} value={form.serie} onChange={ev=>setForm({...form,serie:ev.target.value})}/></div>
          <div><label style={S.label}>AÑO</label><input style={S.input} value={form.anio} onChange={ev=>setForm({...form,anio:ev.target.value})}/></div>
          <div><label style={{...S.label,display:'flex',justifyContent:'space-between',alignItems:'center'}}>HORÓMETRO<button type="button" style={botonNA} title="El horómetro no sirve" onClick={()=>setForm(f=>({...f,horometro:'N/A'}))}>N/A</button></label><input style={S.input} value={form.horometro} onChange={ev=>setForm({...form,horometro:ev.target.value})} placeholder="Ej. 3450 o N/A"/></div>
          <div><label style={S.label}>PRÓXIMO MANTTO</label><CampoFecha  style={S.input} value={form.proximoMantto} onChange={ev=>setForm({...form,proximoMantto:ev.target.value})}/></div>
        </div>
        <div style={S.grid3}>
          <div><label style={S.label}>OPERADOR</label>
            {modoNuevoOperador?(<div style={{display:'flex',gap:8}}><input style={S.input} autoFocus placeholder="Nombre" value={nuevoOperador} onChange={ev=>setNuevoOperador(ev.target.value)}/><button className="btn-sys" style={S.btnVerde} onClick={agregarOperador}>Guardar</button><button className="btn-sys" style={S.btnGris} onClick={()=>setModoNuevoOperador(false)}>✕</button></div>)
            :(<select style={S.input} value={form.operador} onChange={ev=>cambiarOperador(ev.target.value)}><option value="">Sin operador</option>{(form.operador&&!operadores.includes(form.operador)?[...operadores,form.operador]:operadores).map(o=><option key={o}>{o}</option>)}<option value="__nuevo__">+ Agregar operador</option></select>)}
          </div>
          <div><label style={S.label}>UBICACIÓN</label>
            {modoNuevaUbicacion?(<div style={{display:'flex',gap:8}}><input style={S.input} autoFocus placeholder="Ej. Bacalar" value={nuevaUbicacion} onChange={ev=>setNuevaUbicacion(ev.target.value)}/><button className="btn-sys" style={S.btnVerde} onClick={agregarUbicacion}>Guardar</button><button className="btn-sys" style={S.btnGris} onClick={()=>setModoNuevaUbicacion(false)}>✕</button></div>)
            :(<select style={S.input} value={form.ubicacion} onChange={ev=>cambiarUbicacion(ev.target.value)}><option value="">Selecciona</option>{ubicaciones.map(u=><option key={u}>{u}</option>)}<option value="__nueva__">+ Agregar ubicación nueva</option></select>)}
          </div>
          <div><label style={{...S.label,display:'flex',justifyContent:'space-between',alignItems:'center'}}>PLACAS O NÚMERO ECONÓMICO<button type="button" style={botonNA} title="Maquinaria sin placas" onClick={()=>setForm(f=>({...f,placas:'N/A'}))}>N/A</button></label><input style={S.input} value={form.placas} onChange={ev=>setForm({...form,placas:ev.target.value})} placeholder="Placas, No. económico o N/A"/></div>
        </div>
        <div style={{marginBottom:16}}>
          <label style={S.label}>ESTADO DEL EQUIPO</label>
          <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:10}}>
            {['Operativo','Fuera de servicio'].map(op=>{const on=(form.estadoOperativo||'Operativo')===op;const rojo=op==='Fuera de servicio';return(
              <button key={op} type="button" onClick={()=>setForm(f=>({...f,estadoOperativo:op,fueraServicioDesde:op==='Fuera de servicio'?(f.estadoOperativo==='Fuera de servicio'&&f.fueraServicioDesde?f.fueraServicioDesde:new Date().toISOString().slice(0,10)):''}))}
                style={{padding:'9px 16px',border:'2px solid '+(rojo?'#c62828':'#1f8b4c'),borderRadius:4,cursor:'pointer',fontWeight:800,fontSize:13.5,background:on?(rojo?'#c62828':'#1f8b4c'):'#fff',color:on?'#fff':(rojo?'#c62828':'#1f8b4c'),boxShadow:on?'none':'2px 2px 0 #111'}}>
                {rojo?'':'✓ '}{op}
              </button>)})}
          </div>
          {fueraDeServicio(form)&&<div style={{marginBottom:10,maxWidth:260}}><label style={S.label}>FUERA DE SERVICIO DESDE</label><CampoFecha style={S.input} value={form.fueraServicioDesde||''} onChange={ev=>setForm({...form,fueraServicioDesde:ev.target.value})}/></div>}
          <label style={S.label}>{fueraDeServicio(form)?'¿POR QUÉ ESTÁ FUERA DE SERVICIO?':'COMENTARIOS DEL ESTADO (OPCIONAL)'}</label>
          <textarea style={{...S.input,minHeight:62,resize:'vertical'}} value={form.comentarioEstado||''} onChange={ev=>setForm({...form,comentarioEstado:ev.target.value})} placeholder={fueraDeServicio(form)?'Ej. falla en bomba hidráulica, esperando refacción':'Ej. listo para renta'}/>
        </div>
        <div style={{...S.grid4,marginBottom:22}}>
          <div><label style={S.label}>MOTOR</label><input style={S.input} value={form.motor} onChange={ev=>setForm({...form,motor:ev.target.value})}/></div>
          <div><label style={S.label}>CAPACIDAD DE CARGA</label><input style={S.input} value={form.capacidad} onChange={ev=>setForm({...form,capacidad:ev.target.value})} placeholder="Ej. 4,000 kg"/></div>
          <div><label style={S.label}>ALTURA MÁX. DE TRABAJO</label><input style={S.input} value={form.alturaMaxima||''} onChange={ev=>setForm({...form,alturaMaxima:ev.target.value})} placeholder="Ej. 17 m"/></div>
          <div><label style={S.label}>COMBUSTIBLE</label><input style={S.input} value={form.combustible} onChange={ev=>setForm({...form,combustible:ev.target.value})} placeholder="Diésel / Gasolina"/></div>
        </div>
        <div style={{display:'flex',justifyContent:'flex-end',gap:10}}><button className="btn-sys" style={S.btnGris} onClick={()=>setModal(false)}>Cancelar</button><button className="btn-sys" style={S.btn} onClick={guardarForm}>Guardar y abrir ficha</button></div>
      </div></div>)

  // ========================= FICHA =========================
  if(vista==='ficha'&&activo){
    const mFiltrados=manttosFiltrados(activo)
    const filtrosPorTipo={}
    ;(activo.filtros||[]).forEach(f=>{if(!filtrosPorTipo[f.tipo])filtrosPorTipo[f.tipo]=[];filtrosPorTipo[f.tipo].push(f)})

    return(
      <div style={{display:'flex',minHeight:'100vh'}}><Sidebar/><div style={S.page}>

        {modalQr&&<QrEquipoModal equipo={activo} onGuardarToken={t=>guardarEquipoRow(activo.id,{...activo,qrToken:t})} onCerrar={()=>setModalQr(false)}/>}
        {modalEquipo}

        {/* ENCABEZADO + FOTO */}
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:24,gap:20}}>
          <div style={{flex:1}}>
            <h1 style={S.h1}>{activo.tipo||'Equipo'}</h1>
            <p style={S.sub}>{activo.marca} {activo.modelo} · Serie {activo.serie||'s/n'}</p>
            <div style={{display:'flex',gap:10,marginTop:14,flexWrap:'wrap'}}>
              <button className="btn-sys" style={S.btnGris} onClick={()=>setVista('lista')}>← Regresar a la lista</button>
              <button className="btn-sys btn-verde" style={{...S.btnVerde,display:'inline-flex',alignItems:'center',gap:6}} onClick={abrirNuevoMantto} title="Registrar un mantenimiento de este equipo"><IconoMas />Agregar mantenimiento</button>
              <button className="btn-sys btn-word" style={{...S.btn,display:'inline-flex',alignItems:'center',gap:7}} onClick={()=>abrirEditar(activo)}><IconoLapiz width={16} height={16}/>Editar datos generales</button>
              <button className="btn-sys btn-qr" style={S.btnGris} onClick={()=>setModalQr(true)}>Generar código QR</button>
              <button className="btn-sys btn-pdf" style={S.btn} onClick={()=>descargarExpedienteEquipoPDF(activo)}>Descargar PDF</button>
            </div>
          </div>
   <div style={{flexShrink:0,textAlign:'center'}}>
            {activo.fotoUrl?(
              <div style={{width:220,height:160,borderRadius:0,overflow:'hidden',background:'#fff',border:'1px solid #e6e6e6',display:'flex',alignItems:'center',justifyContent:'center',marginBottom:8}}>
                <img src={activo.fotoUrl} alt={activo.tipo} style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain'}}/>
              </div>
            ):(
              <div style={{width:220,height:160,borderRadius:0,background:'#f5f5f5',border:'2px dashed #ccc',display:'flex',alignItems:'center',justifyContent:'center',marginBottom:8,color:'#aaa',fontSize:13}}>Sin foto</div>
            )}
            <div style={{display:'flex',gap:6,justifyContent:'center',alignItems:'center'}}>
              <button type="button" title="Editar información general" aria-label="Editar información general" onClick={()=>abrirEditar(activo)} style={{...S.btnGris,display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'10px 13px'}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>
              <label style={{...S.btn,cursor:'pointer',display:'inline-block'}}>
                Subir foto
                <input type="file" accept="image/*" style={{display:'none'}} onChange={async(ev)=>{
                  const file=ev.target.files[0];if(!file)return
                  const base64=await comprimirImagen(file)
                  actualizarCampo('fotoUrl',base64)
                  ev.target.value=''
                }}/>
              </label>
              {activo.fotoUrl&&<button style={{...S.btnGrisSm,color:'#c62828'}} onClick={()=>actualizarCampo('fotoUrl','')}>Quitar</button>}
            </div>
          </div>
        </div>

        <div style={{display:'flex',flexDirection:'column'}}>
        {/* INFORMACIÓN GENERAL */}
        <Tarjeta {...sec('info')}>
          <h2 style={{...S.h2,marginBottom:18}}>Información General</h2>
          <EstadoFicha e={activo}/>
          <div style={S.grid4}>
            <Dato etiqueta="TIPO DE EQUIPO" valor={activo.tipo}/><Dato etiqueta="MARCA" valor={activo.marca}/><Dato etiqueta="MODELO" valor={activo.modelo}/><Dato etiqueta="SERIE" valor={activo.serie}/>
            <Dato etiqueta="AÑO" valor={activo.anio}/><Dato etiqueta="HORÓMETRO" valor={conHoras(activo.horometro)}/><Dato etiqueta="OPERADOR" valor={activo.operador||'Sin operador'}/><Dato etiqueta="UBICACIÓN" valor={activo.ubicacion}/>
            <Dato etiqueta="MOTOR" valor={activo.motor}/><Dato etiqueta="CAPACIDAD DE CARGA" valor={activo.capacidad}/><Dato etiqueta="ALTURA MÁX. DE TRABAJO" valor={activo.alturaMaxima}/><Dato etiqueta="COMBUSTIBLE" valor={activo.combustible}/>
            <Dato etiqueta="PLACAS O NO. ECONÓMICO" valor={activo.placas}/>
          </div>
          <ProximoMantto fecha={activo.proximoMantto}/>
        </Tarjeta>

        {/* FILTROS MULTI-MARCA */}
        <Tarjeta {...sec('filtros')}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
            <div><h2 style={S.h2}>Filtros de la Máquina</h2><p style={{color:'#777',fontSize:13,margin:'-4px 0 0'}}>{editFiltrosId===activo.id?'Editando: puedes agregar varias marcas por tipo de filtro.':'Vista de los filtros del equipo. Para cambiarlos usa “Editar filtros”.'}</p></div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'flex-end'}}>
              {editFiltrosId===activo.id
                ?<><button style={S.btnSm} onClick={agregarFiltro}><IconoMas />Agregar filtro</button><button className="btn-sys btn-verde" style={S.btnSm} onClick={()=>setEditFiltrosId(null)}>✓ Listo</button></>
                :<button className="btn-sys" style={S.btnGrisSm} onClick={()=>setEditFiltrosId(activo.id)}>✎ Editar filtros</button>}
            </div>
          </div>
          {(!activo.filtros||activo.filtros.length===0)?<p style={{color:'#999',fontSize:14}}>No hay filtros registrados. Usa “Editar filtros” para agregar.</p>:editFiltrosId!==activo.id?(
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead><tr><th style={{...S.th,width:170}}>TIPO</th><th style={{...S.th,width:200}}>MARCA</th><th style={S.th}>NÚMERO DE PARTE</th><th style={{...S.th,width:90,textAlign:'center'}}>COPIAR</th></tr></thead>
              <tbody>{ordenarFiltros(activo.filtros).map((f,i,lista)=>{
                const clase=claseFiltro(f.tipo)
                const inicioGrupo=i===0||claseFiltro(lista[i-1].tipo)!==clase
                return[inicioGrupo&&(
                <tr key={'v-clase-'+clase}><td colSpan={4} style={{padding:'12px 12px 6px',fontSize:12,fontWeight:800,letterSpacing:.6,color:clase==='Sin tipo'?'#c98a00':'var(--acento)',background:'#fafafa',borderBottom:'1px solid #eee'}}>
                  {clase==='Sin tipo'?'SIN TIPO':clase.toUpperCase()} · {lista.filter(x=>claseFiltro(x.tipo)===clase).length}
                </td></tr>),
                <tr key={'v-'+f.id}>
                  <td style={{...S.td,fontWeight:700}}>{f.tipo||<span style={{color:'#c98a00'}}>Sin tipo</span>}</td>
                  <td style={S.td}>{f.marca||<span style={{color:'#bbb'}}>—</span>}</td>
                  <td style={{...S.td,fontFamily:"'Space Mono', monospace",fontWeight:700,fontSize:15,letterSpacing:.4}}>{f.parte||<span style={{color:'#bbb',fontWeight:400}}>—</span>}</td>
                  <td style={{...S.td,textAlign:'center'}}>{f.parte&&<button style={S.btnGrisSm} onClick={()=>{navigator.clipboard.writeText(f.parte);alert('Copiado: '+f.parte)}}>Copiar</button>}</td>
                </tr>]})}</tbody>
            </table>
          ):(
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead><tr><th style={{...S.th,width:150}}>TIPO</th><th style={{...S.th,width:200}}>MARCA</th><th style={S.th}>NÚMERO DE PARTE</th><th style={{...S.th,width:80,textAlign:'center'}}>COPIAR</th><th style={{...S.th,width:50}}></th></tr></thead>
              <tbody>{ordenarFiltros(activo.filtros).map((f,i,lista)=>{
                const clase=claseFiltro(f.tipo)
                const inicioGrupo=i===0||claseFiltro(lista[i-1].tipo)!==clase
                return[inicioGrupo&&(
                <tr key={'clase-'+clase}><td colSpan={5} style={{padding:'12px 12px 6px',fontSize:12,fontWeight:800,letterSpacing:.6,color:clase==='Sin tipo'?'#c98a00':'var(--acento)',background:'#fafafa',borderBottom:'1px solid #eee'}}>
                  {clase==='Sin tipo'?'SIN TIPO · elige de qué es el filtro':clase.toUpperCase()} · {lista.filter(x=>claseFiltro(x.tipo)===clase).length}
                </td></tr>),
                <tr key={f.id}>
                  <td style={S.td}><select style={S.inputSm} value={f.tipo} onChange={ev=>editarFiltro(f.id,'tipo',ev.target.value)}>{!f.tipo&&<option value="">Elige tipo…</option>}{tiposFiltroCon(f.tipo).map(t=><option key={t}>{t}</option>)}</select></td>
                  <td style={S.td}><MarcaFiltro valor={f.marca} onGuardar={v=>editarFiltro(f.id,'marca',v)}/></td>
                  <td style={S.td}><CampoDiferido style={S.inputSm} valor={f.parte} placeholder="Número de parte" onGuardar={v=>editarFiltro(f.id,'parte',v)}/></td>
                  <td style={{...S.td,textAlign:'center'}}><button style={S.btnGrisSm} onClick={()=>{if(f.parte){navigator.clipboard.writeText(f.parte);alert('Copiado: '+f.parte)}}}>Copiar</button></td>
                  <td style={{...S.td,textAlign:'center'}}><DeleteButton size="sm" title="Quitar filtro" onConfirm={()=>quitarFiltro(f.id)}/></td>
                </tr>]})}</tbody>
            </table>
          )}
        </Tarjeta>

        {/* SUMINISTROS */}
        <Tarjeta {...sec('suministros')}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
            <div><h2 style={S.h2}>Suministros del Equipo</h2><p style={{color:'#777',fontSize:13,margin:'-4px 0 0'}}>Capacidades y especificaciones de lo que lleva la máquina.</p></div>
            <button style={S.btnSm} onClick={agregarSuministro}><IconoMas />Agregar suministro</button>
          </div>
          {(!activo.suministros||activo.suministros.length===0)?<p style={{color:'#999',fontSize:14}}>No hay suministros registrados.</p>:(
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead><tr><th style={S.th}>SUMINISTRO</th><th style={{...S.th,width:200}}>CANTIDAD</th><th style={{...S.th,width:250}}>ESPECIFICACIÓN</th><th style={{...S.th,width:50}}></th></tr></thead>
              <tbody>{(activo.suministros||[]).map(s=>(
                <tr key={s.id}>
                  <td style={S.td}><CampoDiferido style={S.inputSm} valor={s.nombre} placeholder="Ej. Aceite de motor" onGuardar={v=>editarSuministro(s.id,'nombre',v)}/></td>
                  <td style={S.td}><CampoDiferido style={S.inputSm} valor={s.cantidad} placeholder="Ej. 10-11 litros" onGuardar={v=>editarSuministro(s.id,'cantidad',v)}/></td>
                  <td style={S.td}><CampoDiferido style={S.inputSm} valor={s.especificacion} placeholder="Ej. 15W-40" onGuardar={v=>editarSuministro(s.id,'especificacion',v)}/></td>
                  <td style={{...S.td,textAlign:'center'}}><DeleteButton size="sm" title="Quitar suministro" onConfirm={()=>quitarSuministro(s.id)}/></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Tarjeta>

        {/* FOTOGRAFÍA */}
        <Tarjeta {...sec('foto')}>
<h2 style={S.h2}>Fotografía del Equipo</h2>
          <div style={{display:'flex',gap:22,alignItems:'center',flexWrap:'wrap',marginTop:12}}>
            {activo.fotoUrl?(
              <button type="button" title="Ver imagen" onClick={()=>setVerFoto(true)} style={{padding:10,background:'#fff',border:'1px solid #e6e6e6',cursor:'zoom-in',width:340,maxWidth:'100%',height:240,display:'flex',alignItems:'center',justifyContent:'center'}}>
                <img src={activo.fotoUrl} alt="Equipo" style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain',display:'block'}}/>
              </button>
            ):(
              <div style={{width:340,maxWidth:'100%',height:240,background:'#f6f6f6',border:'2px dashed #ccc',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:6,color:'#999',fontSize:14}}>
                <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="9" cy="11" r="2"/><path d="m21 17-5-5-8 7"/></svg>
                Sin foto
              </div>
            )}
            <div style={{display:'flex',flexDirection:'column',gap:12}}>
              {activo.fotoUrl&&<button type="button" className="btn-sys" style={S.btnGris} onClick={()=>setVerFoto(true)}>Ver imagen</button>}
              <label className="btn-sys btn-word" style={{...S.btn,cursor:'pointer',textAlign:'center'}}>
                {activo.fotoUrl?'Cambiar foto':'Agregar foto'}
                <input type="file" accept="image/*" style={{display:'none'}} onChange={async(ev)=>{
                  const file=ev.target.files[0];if(!file)return
                  const base64=await comprimirImagen(file)
                  actualizarCampo('fotoUrl',base64)
                  ev.target.value=''
                }}/>
              </label>
              {activo.fotoUrl&&<button type="button" className="btn-sys btn-eliminar" style={S.btnGris} onClick={()=>{if(window.confirm('¿Eliminar la foto del equipo?'))actualizarCampo('fotoUrl','')}}>Eliminar</button>}
            </div>
          </div>
          {verFoto&&activo.fotoUrl&&(
            <div onClick={()=>setVerFoto(false)} style={{position:'fixed',inset:0,background:'rgba(0,0,0,.82)',zIndex:1400,display:'flex',alignItems:'center',justifyContent:'center',padding:24,cursor:'zoom-out'}}>
              <img src={activo.fotoUrl} alt="Equipo" style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain',background:'#fff',padding:10}}/>
              <button type="button" onClick={()=>setVerFoto(false)} aria-label="Cerrar" style={{position:'fixed',top:16,right:16,width:42,height:42,background:'#111',color:'#fff',border:'2px solid #fff',fontSize:18,cursor:'pointer'}}>✕</button>
            </div>
          )}
        </Tarjeta>

        {/* NOTAS */}
        <Tarjeta {...sec('notas')}>
          <NotasEquipo lista={notasDe(activo)} onCambiar={nueva=>actualizarCampos({notasLista:nueva,notas:''})}/>
        </Tarjeta>

        {/* PENDIENTES */}
        <Tarjeta {...sec('pendientes')}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
            <h2 style={S.h2}>Pendientes del Equipo</h2>
            <button style={S.btnSm} onClick={agregarPendiente}><IconoMas />Agregar pendiente</button>
          </div>
          {(!activo.pendientes||activo.pendientes.length===0)?<p style={{color:'#999',fontSize:14}}>No hay pendientes.</p>:(
            <div>{(activo.pendientes||[]).map(p=>(
              <div key={p.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 0',borderBottom:'1px solid #f0f0f0'}}>
                <label className="chk-sys"><input type="checkbox" checked={p.hecho} onChange={()=>togglePendiente(p.id)} /><span className="checkmark"></span></label>
                <span style={{flex:1,fontSize:14,textDecoration:p.hecho?'line-through':'none',color:p.hecho?'#999':'#222'}}>{p.texto}</span>
                <DeleteButton size="sm" title="Quitar pendiente" onConfirm={()=>quitarPendiente(p.id)}/>
              </div>
            ))}</div>
          )}
        </Tarjeta>

        {/* HISTORIAL DE MANTENIMIENTOS */}
        <Tarjeta {...sec('historial')}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:14}}>
            <h2 style={{...S.h2,margin:0}}>Historial de Mantenimientos</h2>
            <button className="btn-sys" style={S.btn} onClick={abrirNuevoMantto}><IconoMas />Agregar mantenimiento</button>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr auto auto',gap:10,alignItems:'end',marginBottom:14}}>
            <div><label style={S.label}>TIPO</label><select style={S.input} value={filtroTipoM} onChange={ev=>setFiltroTipoM(ev.target.value)}><option value="">Todos</option><option>Preventivo</option><option>Correctivo</option></select></div>
            <div><label style={S.label}>DESDE</label><CampoFecha  style={S.input} value={filtroDesde} onChange={ev=>setFiltroDesde(ev.target.value)}/></div>
            <div><label style={S.label}>HASTA</label><CampoFecha  style={S.input} value={filtroHasta} onChange={ev=>setFiltroHasta(ev.target.value)}/></div>
            <button className="btn-sys btn-excel" style={S.btnGris} onClick={()=>descargarExcel(activo)}>Excel</button>
            <button className="btn-sys btn-pdf" style={S.btnGris} onClick={()=>descargarPDF(activo)}>PDF</button>
          </div>
          {mFiltrados.length===0?<p style={{color:'#999',textAlign:'center',padding:20}}>No hay mantenimientos registrados.</p>:(
            <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',minWidth:700}}>
              <thead><tr><th style={S.th}>FECHA</th><th style={S.th}>HORÓMETRO</th><th style={S.th}>TIPO</th><th style={S.th}>DESCRIPCIÓN</th><th style={S.th}>REALIZÓ</th><th style={{...S.th,width:50}}></th></tr></thead>
              <tbody>{mFiltrados.map(m=>(
                <tr key={m.mid} style={{cursor:'pointer'}} onClick={()=>setVerMantto(m)} onMouseOver={ev=>ev.currentTarget.style.background='#faf5f6'} onMouseOut={ev=>ev.currentTarget.style.background='transparent'}>
                  <td style={S.td}>{fFecha(m.fecha)}</td><td style={S.td}>{m.horometro||'—'}</td>
                  <td style={S.td}><span style={{background:m.tipoMantto==='Preventivo'?'#e8f5e9':'#fff4c2',color:m.tipoMantto==='Preventivo'?'#2e7d32':'#8a6100',padding:'3px 10px',borderRadius:20,fontSize:12,fontWeight:700}}>{m.tipoMantto}</span></td>
                  <td style={S.td}>{(m.descripcion||'').slice(0,50)}{(m.descripcion||'').length>50?'...':''}</td>
                  <td style={S.td}>{m.realizadoPor||'—'}</td>
                  <td style={{...S.td,textAlign:'center'}} onClick={ev=>ev.stopPropagation()}><DeleteButton size="sm" title="Eliminar mantenimiento" onConfirm={()=>eliminarMantto(m.mid)}/></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Tarjeta>
        </div>

        {/* DETALLE MANTTO */}
        {verMantto&&(<div style={S.modalBg} onClick={()=>setVerMantto(null)}><div style={S.modal} onClick={ev=>ev.stopPropagation()}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <h2 style={{...S.h2,margin:0}}>Detalle del Mantenimiento</h2>
            <div style={{display:'flex',gap:8}}><button className="btn-sys" style={S.btn} onClick={()=>{editarMantto(verMantto);setVerMantto(null)}}>Editar</button><button className="btn-sys" style={S.btnGris} onClick={()=>setVerMantto(null)}>Cerrar</button></div>
          </div>
          <hr style={{border:'none',borderTop:'1px solid #eee',margin:'14px 0'}}/>
          <div style={S.grid3}>
            <div><div style={S.label}>TIPO</div><div>{verMantto.tipoMantto}</div></div>
            <div><div style={S.label}>FECHA</div><div>{fFecha(verMantto.fecha)}</div></div>
            <div><div style={S.label}>HORÓMETRO</div><div>{verMantto.horometro||'—'}</div></div>
            <div><div style={S.label}>PRÓX. MANTTO</div><div>{fFecha(verMantto.proximoMantto)}</div></div>
            <div><div style={S.label}>REALIZADO POR</div><div>{verMantto.realizadoPor||'—'}</div></div>
            <div><div style={S.label}>SUPERVISOR</div><div>{verMantto.supervisor||'—'}</div></div>
            <div><div style={S.label}>AUTORIZADO POR</div><div>{verMantto.autorizadoPor||'—'}</div></div>
            <div><div style={S.label}>LUGAR</div><div>{verMantto.lugarRealizado||'—'}</div></div>
          </div>
          <div style={{margin:'10px 0'}}><div style={S.label}>DESCRIPCIÓN</div><div style={{whiteSpace:'pre-wrap'}}>{verMantto.descripcion||'—'}</div></div>
          <div style={{margin:'10px 0'}}><div style={S.label}>FILTROS UTILIZADOS</div>
            {(verMantto.filtrosManuales||[]).filter(x=>x.tipo||x.marca||x.parte).map(x=><div key={x.id} style={{fontSize:14,padding:'2px 0'}}>{x.tipo||'Sin tipo'} — {x.marca} — {x.parte} <span style={{color:'#999',fontSize:12}}>(manual)</span></div>)}
            {(verMantto.filtrosUsados||[]).length===0?((verMantto.filtrosManuales||[]).some(x=>x.tipo||x.marca||x.parte)?null:<div style={{color:'#999'}}>Ninguno</div>):
              <div>{(verMantto.filtrosUsados||[]).map(fid=>{const f=(activo.filtros||[]).find(x=>x.id===fid);return f?<div key={fid} style={{fontSize:14,padding:'2px 0'}}>{f.tipo} — {f.marca} — {f.parte}</div>:<div key={fid} style={{color:'#999',fontSize:13}}>Filtro eliminado</div>})}</div>
            }
          </div>
          <div style={S.grid2}><div><div style={S.label}>ACEITE</div><div style={{whiteSpace:'pre-wrap'}}>{verMantto.aceiteDetalle||'—'}</div></div><div><div style={S.label}>GRASA</div><div>{verMantto.grasaDetalle||'—'}</div></div></div>
          {verMantto.insumos&&<div style={{margin:'10px 0'}}><div style={S.label}>INSUMOS ADICIONALES</div><div style={{whiteSpace:'pre-wrap'}}>{verMantto.insumos}</div></div>}
          {verMantto.observaciones&&<div style={{margin:'10px 0'}}><div style={S.label}>OBSERVACIONES</div><div style={{whiteSpace:'pre-wrap'}}>{verMantto.observaciones}</div></div>}
          {(verMantto.pdfArchivo?.path||verMantto.pdfUrl)&&<div style={{margin:'10px 0'}}><div style={S.label}>REPORTE PDF FIRMADO</div>
            {verMantto.pdfArchivo?.path
              ?<button type="button" className="btn-sys btn-pdf" style={S.btn} onClick={()=>verPdfMantto(verMantto.pdfArchivo)}>Ver reporte firmado</button>
              :<a href={verMantto.pdfUrl} target="_blank" rel="noreferrer" style={{color:VINO,fontWeight:700}}>Abrir reporte firmado</a>}
          </div>}
          {verMantto.extras&&verMantto.extras.length>0&&<div style={{margin:'10px 0'}}><div style={S.label}>DATOS ADICIONALES</div>{verMantto.extras.map((ex,i)=><div key={i}><strong>{ex.nombre}:</strong> {ex.valor}</div>)}</div>}
        </div></div>)}

        {visorPdf&&(
          <div onClick={()=>setVisorPdf(null)} style={{position:'fixed',inset:0,background:'rgba(0,0,0,.7)',zIndex:1500,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}>
            <div onClick={ev=>ev.stopPropagation()} style={{background:'#fff',border:'3px solid #111',boxShadow:'6px 6px 0 #111',width:'100%',maxWidth:1000,height:'90vh',display:'flex',flexDirection:'column'}}>
              <div style={{display:'flex',alignItems:'center',gap:10,padding:'10px 14px',borderBottom:'2px solid #111'}}>
                <strong style={{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{visorPdf.nombre}</strong>
                <a className="btn-sys" style={{...S.btnGrisSm,textDecoration:'none'}} href={visorPdf.url} target="_blank" rel="noopener noreferrer">Abrir en pestaña</a>
                <button type="button" className="btn-sys" style={S.btnGrisSm} onClick={()=>setVisorPdf(null)}>Cerrar</button>
              </div>
              {String(visorPdf.tipo).startsWith('image/')
                ?<div style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',overflow:'auto',background:'#f4f4f4'}}><img src={visorPdf.url} alt={visorPdf.nombre} style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain'}}/></div>
                :<iframe title={visorPdf.nombre} src={visorPdf.url} style={{flex:1,width:'100%',border:0}}/>}
            </div>
          </div>
        )}

        <div style={{textAlign:'right',marginBottom:40,display:'flex',justifyContent:'flex-end',alignItems:'center',gap:10}}>
          <span style={{color:'#c62828',fontSize:13,fontWeight:600}}>Eliminar este equipo</span>
          <DeleteButton title="Eliminar este equipo" onConfirm={()=>eliminarEquipo(activo)}/>
        </div>

        {/* MODAL NUEVO/EDITAR MANTTO */}
        {modalMantto&&(<div style={S.modalBg} onClick={()=>cerrarMantto()}><div className="form-mayus" style={S.modal} onClick={ev=>ev.stopPropagation()}>
          <h2 style={{fontSize:22,fontWeight:800,margin:'0 0 6px'}}>{(activo.mantenimientos||[]).some(m=>m.mid===mForm.mid)?'Editar mantenimiento':'Nuevo mantenimiento'}</h2>
          <p style={{color:'#888',fontSize:13,margin:'0 0 8px'}}>{activo.tipo} {activo.marca} {activo.modelo}{activo.serie&&<> · Serie <b style={{color:'#111',letterSpacing:.3}}>{activo.serie}</b></>}</p>
          <p style={{color:'#0b3d91',fontSize:13.5,fontWeight:800,margin:'0 0 18px',padding:'8px 12px',background:'#eaf1fb',borderLeft:'4px solid #0b3d91'}}>Escribe de preferencia con MAYÚSCULAS. Si escribes en minúsculas, aquí se pasa todo a MAYÚSCULAS al guardar.</p>
          <div style={S.grid4}>
            <div><label style={S.label}>TIPO DE MANTTO</label><select style={S.input} value={mForm.tipoMantto} onChange={ev=>setMForm({...mForm,tipoMantto:ev.target.value})}><option>Preventivo</option><option>Correctivo</option></select></div>
            <div><label style={S.label}>FECHA</label><CampoFecha  style={S.input} value={mForm.fecha} onChange={ev=>setMForm({...mForm,fecha:ev.target.value})}/></div>
            <div><label style={S.label}>HORÓMETRO O FECHA</label><input style={S.input} value={mForm.horometro} onChange={ev=>setMForm({...mForm,horometro:ev.target.value})} placeholder="Ej. 3450 hrs"/></div>
            <div><label style={S.label}>PRÓX. MANTENIMIENTO</label><CampoFecha  style={S.input} value={mForm.proximoMantto} onChange={ev=>setMForm({...mForm,proximoMantto:ev.target.value})}/></div>
          </div>
          <div style={{marginBottom:14}}><label style={S.label}>DESCRIPCIÓN DE TRABAJOS</label><textarea style={{...S.input,minHeight:70,resize:'vertical'}} value={mForm.descripcion} onChange={ev=>setMForm({...mForm,descripcion:ev.target.value})} placeholder="Detalla los trabajos realizados..."/></div>

          {/* FILTROS DESDE LA LISTA DEL EQUIPO */}
          {(activo.filtros||[]).length>0&&(
            <div style={{marginBottom:14}}>
              <label style={S.label}>FILTROS UTILIZADOS (de la lista del equipo)</label>
              <div style={{fontSize:12,color:'#777',margin:'-2px 0 8px'}}>Si un filtro está mal, cámbiale el tipo o bórralo; se corrige también en la lista del equipo.</div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(330px,1fr))',gap:'6px 16px'}}>
                {ordenarFiltros(activo.filtros).map(f=>(
                  <div key={f.id} style={{display:'flex',alignItems:'center',gap:8,padding:'3px 0',borderBottom:'1px solid #f0f0f0'}}>
                    <label className="chk-sys" style={{flex:1,minWidth:0,fontSize:14}}>
                      <input type="checkbox" checked={(mForm.filtrosUsados||[]).includes(f.id)} onChange={()=>toggleFiltroMantto(f.id)}/>
                      <span className="checkmark"></span>
                      <span><strong>{f.marca||'—'}</strong> — {f.parte||'s/n'}</span>
                    </label>
                    <select style={{...S.inputSm,width:132,flexShrink:0,fontSize:12.5}} value={f.tipo||''} title="Tipo de filtro" onChange={ev=>editarFiltro(f.id,'tipo',ev.target.value)}>
                      {!f.tipo&&<option value="">Sin tipo</option>}{tiposFiltroCon(f.tipo).map(x=><option key={x} value={x}>{x}</option>)}
                    </select>
                    <DeleteButton size="sm" title="Borrar este filtro de la lista del equipo" onConfirm={()=>{quitarFiltro(f.id);setMForm(m=>({...m,filtrosUsados:(m.filtrosUsados||[]).filter(x=>x!==f.id)}))}}/>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FILTROS MANUALES (cuando se puso uno distinto al de la lista) */}
          <div style={{marginBottom:14}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
              <label style={{...S.label,margin:0}}>FILTROS MANUALES (si se puso uno distinto)</label>
              <button type="button" style={S.btnGrisSm} onClick={()=>setMForm({...mForm,filtrosManuales:[...(mForm.filtrosManuales||[]),{id:uid(),tipo:'',marca:'',parte:''}]})}><IconoMas />Agregar filtro manual</button>
            </div>
            {(mForm.filtrosManuales||[]).map(fm=>(
              <div key={fm.id} style={{display:'grid',gridTemplateColumns:'1fr 1fr 1.3fr auto',gap:8,marginBottom:6,alignItems:'center'}}>
                <select style={S.input} value={fm.tipo} onChange={ev=>setMForm({...mForm,filtrosManuales:mForm.filtrosManuales.map(x=>x.id===fm.id?{...x,tipo:ev.target.value}:x)})}>
                  <option value="">Tipo de filtro</option>{TIPOS_FILTRO.map(t=><option key={t}>{t}</option>)}
                </select>
                <input style={S.input} placeholder="Marca" value={fm.marca} onChange={ev=>setMForm({...mForm,filtrosManuales:mForm.filtrosManuales.map(x=>x.id===fm.id?{...x,marca:ev.target.value}:x)})}/>
                <input style={S.input} placeholder="Número de parte" value={fm.parte} onChange={ev=>setMForm({...mForm,filtrosManuales:mForm.filtrosManuales.map(x=>x.id===fm.id?{...x,parte:ev.target.value}:x)})}/>
                <DeleteButton size="sm" title="Quitar filtro" onConfirm={()=>setMForm({...mForm,filtrosManuales:mForm.filtrosManuales.filter(x=>x.id!==fm.id)})}/>
              </div>
            ))}
          </div>

          {/* ACEITES: de cajón DELO 400; se pueden agregar más */}
          <div style={{marginBottom:14}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
              <label style={{...S.label,margin:0}}>ACEITE (dónde, tipo y cantidad)</label>
              <button type="button" style={S.btnGrisSm} onClick={()=>setMForm(m=>({...m,aceites:[...(m.aceites||[]),{...aceiteNuevo(),donde:(m.aceites||[]).length?'':'MOTOR'}]}))}><IconoMas />Agregar otro aceite</button>
            </div>
            {(mForm.aceites||[]).length===0&&<div style={{fontSize:13,color:'#999',marginBottom:6}}>Sin aceite en este mantenimiento.</div>}
            {(mForm.aceites||[]).map(a=>(
              <FilaAceite key={a.id} a={a} onCambio={n=>setMForm(m=>({...m,aceites:(m.aceites||[]).map(x=>x.id===a.id?n:x)}))} onQuitar={()=>setMForm(m=>({...m,aceites:(m.aceites||[]).filter(x=>x.id!==a.id)}))}/>
            ))}
          </div>
          <div style={{marginBottom:14}}><label style={S.label}>GRASA (detalle)</label><input style={S.input} value={mForm.grasaDetalle} onChange={ev=>setMForm({...mForm,grasaDetalle:ev.target.value})} placeholder="Ej. Grasa EP2"/></div>
          <div style={{marginBottom:14}}>
            <label style={S.label}>INSUMOS ADICIONALES</label>
            <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:8}}>
              {INSUMOS_RAPIDOS.map(x=><button key={x} type="button" style={{...S.btnGrisSm,padding:'5px 10px',fontSize:12}} title={'Agregar '+x.toLowerCase()} onClick={()=>setMForm(m=>{const prev=(m.insumos||'').replace(/\s+$/,'');return{...m,insumos:(prev?prev+'\n':'')+x+' — '}})}>+ {x.charAt(0)+x.slice(1).toLowerCase()}</button>)}
            </div>
            <textarea style={{...S.input,minHeight:60,resize:'vertical'}} value={mForm.insumos||''} onChange={ev=>setMForm({...mForm,insumos:ev.target.value})} placeholder="Toca un botón de arriba y escribe la cantidad. Ej. ANTICONGELANTE — 2 L"/>
          </div>
          <div style={{marginBottom:14}}><label style={S.label}>OBSERVACIONES</label><textarea style={{...S.input,minHeight:60,resize:'vertical'}} value={mForm.observaciones||''} onChange={ev=>setMForm({...mForm,observaciones:ev.target.value})} placeholder="Algo que se detectó, pendientes, recomendaciones..."/></div>
          <div style={{...S.grid4,gridTemplateColumns:'1fr 1fr 1.45fr 1fr'}}>
            <div><label style={S.label}>REALIZADO POR</label><input style={S.input} list="empleados-mantto" placeholder="Elige o escribe" value={mForm.realizadoPor} onChange={ev=>setMForm({...mForm,realizadoPor:ev.target.value})}/></div>
            <div><label style={S.label}>SUPERVISOR</label><input style={S.input} list="empleados-mantto" value={mForm.supervisor||''} onChange={ev=>setMForm({...mForm,supervisor:ev.target.value})} placeholder="Elige o escribe"/></div>
            <div><label style={S.label}>AUTORIZADO POR</label><Autoriza key={mForm.mid} valor={mForm.autorizadoPor} onCambio={v=>setMForm(m=>({...m,autorizadoPor:v}))}/></div>
            {/* empleados de Asistencias para elegir; también se puede escribir a mano */}
            <datalist id="empleados-mantto">{operadores.map(o=><option key={o} value={o}/>)}</datalist>
            <div><label style={S.label}>LUGAR</label><input style={S.input} value={mForm.lugarRealizado} onChange={ev=>setMForm({...mForm,lugarRealizado:ev.target.value})} placeholder="Ej. Taller MAQSOL"/></div>
          </div>
          <div style={S.grid2}>
            <div>
              <label style={S.label}>REPORTE PDF FIRMADO</label>
              {mForm.pdfArchivo?.path?(
                <div style={{display:'flex',gap:8,alignItems:'center',border:'2px solid #111',padding:'7px 10px',minHeight:60,boxSizing:'border-box',background:'#fafafa'}}>
                  <span style={{flex:1,minWidth:0,fontSize:13.5,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>📄 {mForm.pdfArchivo.nombre}</span>
                  <button type="button" className="btn-sys" style={S.btnGrisSm} onClick={()=>verPdfMantto(mForm.pdfArchivo)}>Ver</button>
                  <button type="button" className="btn-sys btn-eliminar" style={S.btnGrisSm} onClick={()=>{if(window.confirm('¿Quitar el reporte de este mantenimiento?'))setMForm(f=>({...f,pdfArchivo:null}))}}>Quitar</button>
                </div>
              ):(
                <label className="btn-sys" style={{...S.btnGris,display:'flex',alignItems:'center',justifyContent:'center',gap:8,cursor:subiendoPdf?'wait':'pointer',minHeight:56,boxSizing:'border-box'}}>
                  {subiendoPdf?'Subiendo…':'Subir reporte (PDF o foto)'}
                  <input type="file" accept="application/pdf,image/*" style={{display:'none'}} disabled={subiendoPdf} onChange={ev=>subirPdfMantto(ev,activo)}/>
                </label>
              )}
              {mForm.pdfUrl&&!mForm.pdfArchivo?.path&&<a href={mForm.pdfUrl} target="_blank" rel="noreferrer" style={{display:'inline-block',marginTop:6,fontSize:12.5,color:VINO,fontWeight:700}}>Ver liga anterior</a>}
            </div>
          </div>
          <div style={{marginBottom:14,marginTop:6}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}><label style={{...S.label,margin:0}}>DATOS ADICIONALES</label><button style={S.btnGrisSm} onClick={agregarExtra}><IconoMas />Agregar dato</button></div>
            {mForm.extras.map((ex,i)=>(<div key={i} style={{display:'flex',gap:8,marginBottom:6,alignItems:'center'}}><input style={{...S.input,width:'40%'}} placeholder="Nombre" value={ex.nombre} onChange={ev=>editarExtra(i,'nombre',ev.target.value)}/><input style={S.input} placeholder="Valor" value={ex.valor} onChange={ev=>editarExtra(i,'valor',ev.target.value)}/><DeleteButton size="sm" title="Quitar dato" onConfirm={()=>quitarExtra(i)}/></div>))}
          </div>
          <div style={{display:'flex',justifyContent:'flex-end',gap:10,marginTop:10}}><button className="btn-sys" style={S.btnGris} onClick={()=>cerrarMantto()}>Cancelar</button><button className="btn-sys" style={S.btn} onClick={guardarMantto}>Guardar mantenimiento</button></div>
        </div></div>)}

      </div></div>
    )
  }

  // ========================= LISTA =========================
  if(cargandoEquipos) return(
    <div style={{display:'flex',minHeight:'100vh'}}><Sidebar/><div style={{...S.page,display:'flex',alignItems:'center',justifyContent:'center'}}>
      <CargandoMaq texto="Cargando equipos…"/>
    </div></div>
  )

  return(
    <div style={{display:'flex',minHeight:'100vh'}}><Sidebar/><div style={S.page}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20}}>
        <div><h1 style={S.h1}>Equipos Internos</h1><p style={S.sub}>Maquinaria propiedad de MAQSOL · {equipos.length} equipos registrados</p></div>
        <div style={{display:'flex',gap:10}}><button className="btn-sys btn-excel" style={S.btnGris} onClick={exportarLista}>Descargar lista</button><button className="btn-sys btn-pdf" style={S.btnGris} onClick={()=>{setFichaId('');setElegirFicha(true)}}>Descargar ficha</button><button className="btn-sys" style={S.btn} onClick={abrirNuevo}><IconoMas />Agregar equipo</button></div>
      </div>
      <ProximosMantenimientos equipos={equipos} onAbrir={e=>{setActivoId(e.id);setVista('ficha')}} onMantto={e=>altaRapidaMantto(e)}/>
      <div style={S.card}>
        <div style={{display:'grid',gridTemplateColumns:'2fr 1.4fr',gap:18,alignItems:'start'}}>
          <div><label style={S.label}>BUSCAR</label><input style={S.input} placeholder="Equipo, marca, modelo o serie" value={busqueda} onChange={ev=>setBusqueda(ev.target.value)}/></div>
          <div>
            <label style={S.label}>TIPO DE EQUIPO</label>
            {modoNuevoTipoFiltro?(<div style={{display:'flex',gap:8}}><input style={S.input} autoFocus placeholder="Ej. Excavadora" value={nuevoTipoFiltro} onChange={ev=>setNuevoTipoFiltro(ev.target.value)}/><button className="btn-sys" style={S.btnVerde} onClick={agregarTipoDesdeFiltro}>Guardar</button><button className="btn-sys" style={S.btnGris} onClick={()=>setModoNuevoTipoFiltro(false)}>✕</button></div>):(
              <div style={{display:'flex',gap:8}}><select style={S.input} value={fTipo} onChange={ev=>setFTipo(ev.target.value)}><option value="">Todos los tipos</option>{tipos.map(t=><option key={t}>{t}</option>)}</select><button className="btn-sys" style={{...S.btnGris,whiteSpace:'nowrap'}} onClick={()=>setModoNuevoTipoFiltro(true)}><IconoMas />Tipo</button></div>
            )}
            {fTipo&&!modoNuevoTipoFiltro?<button onClick={eliminarTipo} style={{background:'none',border:'none',color:'#c62828',fontSize:12,cursor:'pointer',padding:'6px 0 0',textDecoration:'underline'}}>Quitar "{fTipo}"</button>:null}
          </div>
        </div>
      </div>
      <div style={{...S.card,padding:0,overflowX:'auto'}}>
        <table className="tabla-centrada" style={{width:'100%',borderCollapse:'collapse',minWidth:950}}>
          <thead><tr><th style={{...TH,width:44,textAlign:'center'}}>★</th><th style={TH}>EQUIPO</th><th style={TH}>MARCA</th><th style={TH}>MODELO</th><th style={TH}>SERIE</th><th style={TH}>HORÓMETRO</th><th style={TH}>ÚLTIMO OPERADOR</th><th style={TH}>UBICACIÓN</th><th style={TH}>ESTADO</th><th style={TH}>ÚLT. PREVENTIVO</th><th style={TH}>ÚLT. CORRECTIVO</th><th style={TH}>PRÓX. MANTTO</th><th style={{...TH,width:84,textAlign:'center'}}></th></tr></thead>
          <tbody>
            {filtrados.length===0?<tr><td style={{...TD,textAlign:'center',color:'#999',padding:40}} colSpan={13}>No hay equipos. Usa "Agregar equipo".</td></tr>
            :filtrados.map(e=>(<tr key={e.id} style={{cursor:'pointer',transition:'transform 0.15s ease'}} onClick={()=>{setActivoId(e.id);setVista('ficha')}} onMouseOver={ev=>{ev.currentTarget.style.background='#faf5f6';ev.currentTarget.style.transform='translateX(-4px)'}} onMouseOut={ev=>{ev.currentTarget.style.background='transparent';ev.currentTarget.style.transform='none'}}>
              <td style={{...TD,textAlign:'center',padding:'0 4px'}} onClick={ev=>toggleFav(e.id,ev)}><span style={{fontSize:20,cursor:'pointer',color:favs.has(e.id)?'#f4b400':'#ddd',transition:'color .15s'}}>★</span></td>
              <td style={{...TD,fontWeight:700,maxWidth:130}}>{e.tipo}</td><td style={TD}>{e.marca}</td><td style={TD}>{e.modelo}</td><td style={TD}>{e.serie}</td>
              <td style={TD}>{conHoras(e.horometro)||'—'}</td><td style={{...TD,maxWidth:130}}>{e.operador||<span style={{color:'#c98a00',fontWeight:700}}>Sin operador</span>}</td>
              <td style={TD}>{e.ubicacion}</td>
              <td style={{...TD,minWidth:140,maxWidth:170}} onClick={ev=>ev.stopPropagation()}>
                <select className={'sel-estado-eq '+(fueraDeServicio(e)?'fuera':'ok')} style={{minWidth:0,maxWidth:'100%'}} value={fueraDeServicio(e)?'Fuera de servicio':'Operativo'} onChange={ev=>cambiarEstadoTabla(e,ev.target.value)} title="Cambiar el estado del equipo">
                  <option value="Operativo">✓ Operativo</option>
                  <option value="Fuera de servicio">Fuera de servicio</option>
                </select>
                <div onClick={()=>editarComentarioTabla(e)} title="Clic para escribir o cambiar el comentario" style={{cursor:'pointer',fontSize:12,color:e.comentarioEstado?(fueraDeServicio(e)?'#a32020':'#666'):'#aaa',marginTop:6,lineHeight:1.3,overflow:'hidden',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical'}}>{e.comentarioEstado||'+ Agregar comentario'}</div>
              </td>
              <td style={{...TD,minWidth:104}}>{(()=>{const m=ultimoDeTipo(e,'Preventivo');return m?<span style={{display:"flex",flexDirection:"column",gap:4,alignItems:"center"}}><span style={{fontSize:13}}>{fFecha(m.fecha)}</span><BadgeMantto tipo="Preventivo"/></span>:<span style={{color:"#999",fontSize:13}}>Sin registro</span>})()}</td>
              <td style={{...TD,minWidth:130,maxWidth:170}}>{(()=>{const m=ultimoDeTipo(e,'Correctivo');return m?<span style={{display:"flex",flexDirection:"column",gap:4,alignItems:"center"}}><span style={{fontSize:13}}>{fFecha(m.fecha)}</span><BadgeMantto tipo="Correctivo"/>{m.descripcion&&<span title={m.descripcion} style={{fontSize:12,color:"#6b4e00",lineHeight:1.3,overflow:"hidden",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical"}}>{m.descripcion}</span>}</span>:<span style={{color:"#999",fontSize:13}}>Sin registro</span>})()}</td><td style={TD}><Semaforo fecha={e.proximoMantto}/></td>
              <td style={{...TD,textAlign:'center'}} onClick={ev=>ev.stopPropagation()}>
                <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:8}}>
                  <button className="btn-sys" style={{...S.btnSm,padding:'6px 10px',fontSize:12,whiteSpace:'nowrap',display:'inline-flex',alignItems:'center',gap:4}} onClick={ev=>altaRapidaMantto(e,ev)} title="Registrar un mantenimiento de este equipo"><IconoMas />Mantto</button>
                  <DeleteButton size="sm" title="Eliminar equipo" onConfirm={()=>eliminarEquipo(e)}/>
                </div>
              </td>
            </tr>))}
          </tbody>
        </table>
      </div>

      {/* MODAL ALTA/EDICIÓN EQUIPO */}
      {elegirFicha&&(<div style={S.modalBg} onClick={()=>setElegirFicha(false)}><div style={{...S.modal,maxWidth:520}} onClick={ev=>ev.stopPropagation()}>
        <h2 style={{fontSize:22,fontWeight:800,margin:'0 0 4px'}}>Descargar ficha de equipo</h2>
        <p style={{color:'#777',fontSize:14,margin:'0 0 16px'}}>Elige el equipo; la ficha sale en PDF con sus datos, filtros, suministros, pendientes y últimos mantenimientos.</p>
        <label style={S.label}>EQUIPO</label>
        <select style={{...S.input,marginBottom:18}} value={fichaId} onChange={ev=>setFichaId(ev.target.value)} autoFocus>
          <option value="">Selecciona un equipo…</option>
          {[...equipos].sort((a,b)=>(a.tipo+a.marca+a.modelo).localeCompare(b.tipo+b.marca+b.modelo,'es')).map(e=><option key={e.id} value={e.id}>{[e.tipo,e.marca,e.modelo].filter(Boolean).join(' ')}{e.serie?' · '+e.serie:''}{fueraDeServicio(e)?' · fuera de servicio':''}</option>)}
        </select>
        <div style={{display:'flex',justifyContent:'flex-end',gap:10}}>
          <button className="btn-sys" style={S.btnGris} onClick={()=>setElegirFicha(false)}>Cancelar</button>
          <button className="btn-sys btn-pdf" style={{...S.btn,opacity:fichaId?1:.5}} onClick={()=>{const e=equipos.find(x=>x.id===fichaId);if(!e)return alert('Elige un equipo primero.');descargarExpedienteEquipoPDF(e);setElegirFicha(false)}}>Descargar PDF</button>
        </div>
      </div></div>)}
      {modalEquipo}

    </div></div>
  )
}
