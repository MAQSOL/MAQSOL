import { useState } from 'react'
import { useListaCompartida, useListaCatalogo } from '../../hooks/useSharedTable'
import Sidebar from '../../components/Sidebar'
import DeleteButton from '../../components/DeleteButton'
import { descargarExcelBonito, nombreArchivoFecha } from '../../utils/exportExcel'
import { IconoMas } from '../../components/Icons'
import CampoFecha from "../../components/CampoFecha"

const VINO = 'var(--acento)'
const KEY_EXTERNOS = 'equiposExternos'
const KEY_PROVEEDORES = 'proveedoresExternos'
// Contacto fijo de cada proveedor (tiene prioridad; si no está aquí, se usa el último capturado)
const CONTACTOS_PROVEEDOR = {
  MADISA: { contacto: 'Gaston Mojica', tel: '+52 998 239 0646' },
  SEGAMAC: { contacto: 'Debany', tel: '+52 81 8053 5004' },
}
const KEY_TIPOS = 'tiposEquipoInterno' // mismo catálogo de tipos que Equipos Internos

const TIPOS_INICIALES = ['Manipulador telescópico','Montacargas','Plataforma de tijera','Plataforma articulada','Minicargador','Retroexcavadora','Torre de iluminación','Generador']

// Periodo de renta: la fecha fin se calcula sola (mismos planes que Rentas Activas)
const PERIODOS_RENTA = [
  { clave: '1d', dias: 1, etiqueta: '1 día' },
  { clave: '6d', dias: 6, etiqueta: '6 días', detalle: 'semana' },
  { clave: '14d', dias: 14, etiqueta: '14 días', detalle: '2 semanas' },
  { clave: '28d', dias: 28, etiqueta: '28 días', detalle: 'mes' },
  { clave: 'manual', etiqueta: 'Manual', detalle: 'elige la fecha' }
]
// el día de inicio cuenta como día 1: 6 días desde el lunes terminan el sábado
function finDePeriodo(inicio, dias){
  if(!inicio||!dias)return ''
  const d=new Date(inicio+'T00:00:00');if(isNaN(d))return ''
  d.setDate(d.getDate()+dias-1)
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
}
const diasDePeriodo=(clave)=>PERIODOS_RENTA.find(x=>x.clave===clave)?.dias

const EQUIPO_NUEVO = {
  id:'',tipo:'',marca:'',modelo:'',serie:'',
  proveedor:'',contactoProveedor:'',telProveedor:'',
  cliente:'',ubicacion:'',
  fechaInicio:'',fechaFinEstimada:'',fechaDevolucion:'',
  costoProveedor:'',periodoCosto:'Diario',precioCliente:'',
  estado:'Rentado',renovada:false,notas:'',
  ultimoMantto:'',proximoMantto:'',realizadoPor:'',linkReporte:''
}

const S = {
  page:{padding:'24px 28px',fontFamily:'inherit',color:'#222',flex:1,overflowY:'auto'},
  h1:{fontSize:30,fontWeight:800,margin:0,letterSpacing:"-0.02em",fontFamily:"'Montserrat',sans-serif"},
  h2:{fontSize:20,fontWeight:800,marginTop:0,fontFamily:"'Montserrat',sans-serif"},
  sub:{color:'#777',margin:'4px 0 0',fontSize:14,fontFamily:"'Montserrat',sans-serif"},
  card:{background:'#fff',border:'3px solid #111',borderRadius:0,padding:24,marginBottom:28,boxShadow:'6px 6px 0 #111'},
  btn:{background:VINO,color:'#fff',border:'none',borderRadius:0,padding:'10px 18px',fontWeight:700,cursor:'pointer',fontSize:14},
  btnSm:{background:VINO,color:'#fff',border:'none',borderRadius:0,padding:'6px 14px',fontWeight:700,cursor:'pointer',fontSize:13},
  btnGris:{background:'#e9e9e9',color:'#333',border:'none',borderRadius:0,padding:'10px 18px',fontWeight:700,cursor:'pointer',fontSize:14},
  btnGrisSm:{background:'#e9e9e9',color:'#333',border:'none',borderRadius:0,padding:'6px 14px',fontWeight:700,cursor:'pointer',fontSize:13},
  btnVerde:{background:'#1f8b4c',color:'#fff',border:'none',borderRadius:0,padding:'10px 18px',fontWeight:700,cursor:'pointer',fontSize:14},
  input:{width:'100%',padding:'11px 12px',border:'2px solid #222',borderRadius:0,fontSize:14,boxSizing:'border-box',background:'#fff'},
  label:{fontSize:12,fontWeight:700,color:'#444',marginBottom:5,display:'block',letterSpacing:'0.5px'},
  th:{textAlign:'left',padding:'13px 16px',fontSize:12,letterSpacing:0.5,color:'#fff',background:'#111',fontWeight:700,whiteSpace:'nowrap',borderRight:'1px solid #2a2a2a'},
  td:{padding:'14px 16px',borderBottom:'2px solid #f0f0f0',fontSize:14,whiteSpace:'nowrap'},
  equis:{background:'transparent',border:'none',color:'#c62828',fontSize:18,fontWeight:700,cursor:'pointer',lineHeight:1,padding:'2px 6px',borderRadius:0},
  modalBg:{position:'fixed',inset:0,background:'rgba(0,0,0,.55)',display:'flex',alignItems:'flex-start',justifyContent:'center',padding:30,overflowY:'auto',zIndex:999},
  modal:{background:'#fff',border:'3px solid #111',borderRadius:0,boxShadow:'8px 8px 0 #111',padding:26,width:'100%',maxWidth:820},
  grid2:{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:14,marginBottom:14},
  grid3:{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:14,marginBottom:14},
  grid4:{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:14,marginBottom:14},
}

function uid(){return 'x'+Date.now()+Math.random().toString(36).slice(2,6)}
function fFecha(f){return f?new Date(f+'T00:00:00').toLocaleDateString('es-MX',{day:'2-digit',month:'2-digit',year:'numeric'}):'—'}
function diasPara(f){if(!f)return null;const h=new Date();h.setHours(0,0,0,0);return Math.round((new Date(f+'T00:00:00')-h)/86400000)}

function SemaforoMantto({fecha}){
  const d=diasPara(fecha)
  if(d===null)return <span style={{color:'#999'}}>Sin fecha</span>
  let color='#1f8b4c',texto='Faltan '+d+' d'
  if(d<0){color='#c62828';texto='Vencido '+Math.abs(d)+' d'} else if(d<=15){color='#c98a00'}
  return(<span style={{display:'inline-flex',alignItems:'center',gap:7}}><span style={{width:9,height:9,borderRadius:'50%',background:color,display:'inline-block'}}/><span>{fFecha(fecha)}</span><span style={{color,fontSize:12,fontWeight:700}}>({texto})</span></span>)
}

function linkSeguro(u){
  const t=(u||'').trim()
  if(!t)return ''
  return /^https?:\/\//i.test(t)?t:'https://'+t
}

function BadgeRenovada({renovada,onClick}){
  return(
    <span
      onClick={onClick}
      title={onClick?'Click para cambiar':''}
      style={{background:renovada?'#e8f5e9':'#f5f5f5',color:renovada?'#2e7d32':'#999',
        padding:'3px 10px',borderRadius:20,fontSize:12,fontWeight:700,whiteSpace:'nowrap',
        cursor:onClick?'pointer':'default',userSelect:'none'}}
    >{renovada?'Renovada':'No renovada'}</span>
  )
}

function BadgeEstado({estado}){
  const map={
    'Rentado':{bg:'#e3f2fd',c:'#1565c0'},
    'Reservado':{bg:'#fff3e0',c:'#c98a00'},
    'Devuelto':{bg:'#eeeeee',c:'#666'}
  }
  const s=map[estado]||map['Rentado']
  return <span style={{background:s.bg,color:s.c,padding:'3px 10px',borderRadius:20,fontSize:12,fontWeight:700,whiteSpace:'nowrap'}}>{estado}</span>
}

function SemaforoFin({fecha,estado}){
  if(estado==='Devuelto')return <span style={{color:'#999'}}>—</span>
  const d=diasPara(fecha)
  if(d===null)return <span style={{color:'#999'}}>Sin fecha</span>
  let color='#1f8b4c',texto='Faltan '+d+' d'
  if(d<0){color='#c62828';texto='Vencido '+Math.abs(d)+' d'} else if(d<=3){color='#c98a00'}
  return(<span style={{display:'inline-flex',alignItems:'center',gap:7}}><span style={{width:9,height:9,borderRadius:'50%',background:color,display:'inline-block'}}/><span>{fFecha(fecha)}</span><span style={{color,fontSize:12,fontWeight:700}}>({texto})</span></span>)
}

export default function EquiposExternos(){
  const[equipos,guardarEquipos]=useListaCompartida('equipos_externos')
  const[proveedores,guardarProveedores]=useListaCatalogo('proveedores')
  const[tipos,guardarTipos]=useListaCatalogo('tipos_equipo',TIPOS_INICIALES)
  const[modal,setModal]=useState(false)
  const[form,setForm]=useState(EQUIPO_NUEVO)
  const[modoNuevoProveedor,setModoNuevoProveedor]=useState(false)
  const[nuevoProveedor,setNuevoProveedor]=useState('')
  const[modoNuevoTipoForm,setModoNuevoTipoForm]=useState(false)
  const[nuevoTipoForm,setNuevoTipoForm]=useState('')
  const[busqueda,setBusqueda]=useState('')
  const[fEstado,setFEstado]=useState('')
  const[fProveedor,setFProveedor]=useState('')

  function abrirNuevo(){setForm({...EQUIPO_NUEVO,id:'EXT-'+Date.now(),fechaInicio:new Date().toISOString().slice(0,10)});setModoNuevoProveedor(false);setModoNuevoTipoForm(false);setModal(true)}
  function abrirEditar(eq){setForm({...EQUIPO_NUEVO,...eq});setModoNuevoProveedor(false);setModoNuevoTipoForm(false);setModal(true)}
  function guardarForm(){
    if(!form.tipo.trim()){alert('Selecciona el tipo de equipo.');return}
    if(!form.proveedor.trim()){alert('Indica de qué proveedor se subarrienda el equipo.');return}
    const existe=equipos.some(e=>e.id===form.id)
    // al guardar desde el formulario ya cuenta como completo (los que vienen de Alquileres llegan incompletos)
    const lista=existe?equipos.map(e=>e.id===form.id?{...e,...form,incompleto:false}:e):[...equipos,form]
    guardarEquipos(lista);setModal(false)
  }
  function eliminarEquipo(eq){
    guardarEquipos(equipos.filter(e=>e.id!==eq.id))
  }
  function toggleRenovada(eq){
    guardarEquipos(equipos.map(e=>e.id===eq.id?{...e,renovada:!e.renovada}:e))
  }
  function marcarDevuelto(eq){
    guardarEquipos(equipos.map(e=>e.id===eq.id?{...e,estado:'Devuelto',fechaDevolucion:new Date().toISOString().slice(0,10)}:e))
  }
  function agregarProveedor(){const n=nuevoProveedor.trim();if(!n)return;if(!proveedores.includes(n))guardarProveedores([...proveedores,n].sort());setForm({...form,proveedor:n});setNuevoProveedor('');setModoNuevoProveedor(false)}
  // contacto y teléfono del proveedor: el fijo de CONTACTOS_PROVEEDOR, o el último capturado con ese proveedor
  function contactoDeProveedor(prov){
    const k=String(prov||'').trim().toLowerCase();if(!k)return null
    const fijo=Object.entries(CONTACTOS_PROVEEDOR).find(([n])=>n.toLowerCase()===k)
    if(fijo)return fijo[1]
    const eq=equipos.find(e=>e.id!==form.id&&String(e.proveedor||'').trim().toLowerCase()===k&&(e.contactoProveedor||e.telProveedor))
    return eq?{contacto:eq.contactoProveedor||'',tel:eq.telProveedor||''}:null
  }
  function cambiarProveedor(v){
    if(v==='__nuevo__'){setModoNuevoProveedor(true);return}
    setModoNuevoProveedor(false)
    const c=contactoDeProveedor(v)
    const cambio=v!==form.proveedor
    setForm({...form,proveedor:v,
      contactoProveedor:c?(c.contacto||form.contactoProveedor):(cambio&&form.proveedor?'':form.contactoProveedor),
      telProveedor:c?(c.tel||form.telProveedor):(cambio&&form.proveedor?'':form.telProveedor)})
  }
  function agregarTipoDesdeForm(){const n=nuevoTipoForm.trim();if(!n)return;if(!tipos.includes(n))guardarTipos([...tipos,n].sort());setForm({...form,tipo:n});setNuevoTipoForm('');setModoNuevoTipoForm(false)}
  function cambiarTipoForm(v){if(v==='__nuevo__'){setModoNuevoTipoForm(true);return};setModoNuevoTipoForm(false);setForm({...form,tipo:v})}

  const filtrados=equipos.filter(e=>{
    const t=(e.tipo+' '+e.marca+' '+e.modelo+' '+e.serie+' '+e.cliente+' '+e.proveedor).toLowerCase()
    return t.includes(busqueda.toLowerCase())&&(!fEstado||e.estado===fEstado)&&(!fProveedor||e.proveedor===fProveedor)
  })

  function exportarLista(){
    const columnas=['Equipo','Marca','Modelo','Serie','Proveedor','Cliente','Estado','Fecha inicio','Fecha fin estimada','Último mantto','Próximo mantto','Realizado por','Reporte fotográfico']
    const filas=filtrados.map(e=>[e.tipo,e.marca,e.modelo,e.serie,e.proveedor,e.cliente,e.estado,fFecha(e.fechaInicio),fFecha(e.fechaFinEstimada),fFecha(e.ultimoMantto),fFecha(e.proximoMantto),e.realizadoPor||'',linkSeguro(e.linkReporte)])
    descargarExcelBonito({
      titulo:'Equipos Externos',
      subtitulo:'Maquinaria subarrendada de terceros · '+filtrados.length+' registros',
      columnas,filas,
      nombreArchivo:nombreArchivoFecha('EQ-EXTERNOS')
    })
  }

  const activos=equipos.filter(e=>e.estado!=='Devuelto').length

  return(
    <div style={{display:'flex',minHeight:'100vh'}}><Sidebar/><div style={S.page}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20}}>
        <div><h1 style={S.h1}>Equipos Externos</h1><p style={S.sub}>Maquinaria que subarrendamos de terceros para clientes · {activos} activos de {equipos.length} registrados</p></div>
        <div style={{display:'flex',gap:10}}><button className="btn-sys btn-excel" style={S.btnGris} onClick={exportarLista}>Descargar lista</button><button className="btn-sys" style={S.btn} onClick={abrirNuevo}><IconoMas />Agregar equipo subarrendado</button></div>
      </div>

      {equipos.some(e=>e.incompleto)&&(
        <div style={{background:'#fff8e1',border:'1px solid #f3d27a',color:'#7a5a00',borderRadius:0,padding:'12px 16px',fontSize:14,marginBottom:18}}>
          <strong>Favor de terminar de rellenar la información.</strong> {equipos.filter(e=>e.incompleto).length} equipo(s) se dieron de alta desde Alquileres con datos incompletos (proveedor, contacto...). Tócalos en la lista para completarlos.
        </div>
      )}

      <div style={S.card}>
        <div style={{display:'grid',gridTemplateColumns:'1.6fr 1fr 1fr',gap:18,alignItems:'end'}}>
          <div><label style={S.label}>BUSCAR</label><input style={S.input} placeholder="Equipo, marca, modelo, cliente o proveedor" value={busqueda} onChange={ev=>setBusqueda(ev.target.value)}/></div>
          <div><label style={S.label}>ESTADO</label><select style={S.input} value={fEstado} onChange={ev=>setFEstado(ev.target.value)}><option value="">Todos</option><option>Rentado</option><option>Reservado</option><option>Devuelto</option></select></div>
          <div><label style={S.label}>PROVEEDOR</label><select style={S.input} value={fProveedor} onChange={ev=>setFProveedor(ev.target.value)}><option value="">Todos</option>{proveedores.map(p=><option key={p}>{p}</option>)}</select></div>
        </div>
      </div>

      <div style={{...S.card,padding:0,overflowX:'auto',scrollbarWidth:'none',msOverflowStyle:'none'}} className="hide-scroll">
        <table style={{width:'100%',borderCollapse:'collapse',minWidth:1900}}>
          <thead><tr>
            <th style={S.th}>EQUIPO</th><th style={S.th}>MARCA / MODELO</th><th style={S.th}>PROVEEDOR</th><th style={S.th}>CLIENTE</th>
            <th style={S.th}>ESTADO</th><th style={S.th}>RENOVADA</th><th style={S.th}>INICIO</th><th style={S.th}>FIN ESTIMADO</th>
            <th style={S.th}>ÚLTIMO MANTTO</th><th style={S.th}>PRÓXIMO MANTTO</th><th style={S.th}>REALIZÓ</th><th style={S.th}>REPORTE</th>
<th style={{...S.th,width:90,textAlign:'center'}}></th>
          </tr></thead>
          <tbody>
            {filtrados.length===0?<tr><td style={{...S.td,textAlign:'center',color:'#999',padding:40}} colSpan={12}>No hay equipos subarrendados registrados. Usa "Agregar equipo subarrendado".</td></tr>
            :filtrados.map(e=>(<tr key={e.id} title="Clic para editar" onClick={()=>abrirEditar(e)} style={{cursor:'pointer',transition:'transform 0.15s ease'}} onMouseOver={ev=>{ev.currentTarget.style.background='#faf5f6';ev.currentTarget.style.transform='translateX(-4px)'}} onMouseOut={ev=>{ev.currentTarget.style.background='transparent';ev.currentTarget.style.transform='none'}}>
              <td style={{...S.td,fontWeight:700,cursor:'pointer',minWidth:290}}>{e.tipo}{e.incompleto&&<div style={{marginTop:8,display:'flex',gap:14,alignItems:'center',flexWrap:'wrap'}}><span className="chip-faltan" style={{background:'#fff3c4',color:'#7a5a00',fontSize:12,fontWeight:700,padding:'4px 14px',borderRadius:0}}>Faltan datos</span><button className="btn-no-rellenar" onClick={ev=>{ev.stopPropagation();guardarEquipos(equipos.map(x=>x.id===e.id?{...x,incompleto:false}:x))}} style={{background:'none',border:'none',color:'#7a5a00',fontSize:11.5,fontWeight:700,cursor:'pointer',textDecoration:'underline',padding:0}}>No quiero rellenarlo</button></div>}</td>
              <td style={S.td}>{e.marca} {e.modelo}{e.serie?<div style={{color:'#999',fontSize:12}}>Serie: {e.serie}</div>:null}</td>
              <td style={S.td}>{e.proveedor}{e.telProveedor?<div style={{color:'#999',fontSize:12}}>{e.telProveedor}</div>:null}</td>
              <td style={S.td}>{e.cliente||<span style={{color:'#bbb'}}>—</span>}</td>
              <td style={S.td}><BadgeEstado estado={e.estado}/></td>
              <td style={S.td} onClick={ev=>ev.stopPropagation()}><BadgeRenovada renovada={!!e.renovada} onClick={()=>toggleRenovada(e)}/></td>
              <td style={S.td}>{fFecha(e.fechaInicio)}</td>
              <td style={S.td}><SemaforoFin fecha={e.fechaFinEstimada} estado={e.estado}/></td>
              <td style={S.td}>{fFecha(e.ultimoMantto)}</td>
              <td style={S.td}>{e.estado==='Devuelto'?<span style={{color:'#999'}}>—</span>:<SemaforoMantto fecha={e.proximoMantto}/>}</td>
              <td style={S.td}>{e.realizadoPor||<span style={{color:'#bbb'}}>—</span>}</td>
              <td style={S.td}>{e.linkReporte?<a href={linkSeguro(e.linkReporte)} target="_blank" rel="noopener noreferrer" style={{color:VINO,fontWeight:700}} onClick={ev=>ev.stopPropagation()}>Ver reporte</a>:<span style={{color:'#bbb'}}>—</span>}</td>
              <td style={{...S.td,whiteSpace:'nowrap',cursor:'default'}} onClick={ev=>ev.stopPropagation()}>
                <div style={{display:'flex',alignItems:'center',justifyContent:'flex-end',gap:6}}>
                  {e.estado!=='Devuelto'&&<button className="btn-sys" style={S.btnGrisSm} onClick={()=>marcarDevuelto(e)} title="Marcar como devuelto al proveedor">✓ Devolver</button>}
                  <DeleteButton size="sm" title="Eliminar equipo" onConfirm={()=>eliminarEquipo(e)}/>
                </div>
              </td>
            </tr>))}
          </tbody>
        </table>
      </div>

      {/* MODAL ALTA/EDICIÓN */}
      {modal&&(<div style={S.modalBg} onClick={()=>setModal(false)}><div style={S.modal} onClick={ev=>ev.stopPropagation()}>
        <h2 style={{fontSize:22,fontWeight:800,margin:0}}>{equipos.some(e=>e.id===form.id)?'Editar equipo subarrendado':'Nuevo equipo subarrendado'}</h2>
        <p style={{color:'#888',fontSize:13,margin:'4px 0 18px'}}>Maquinaria que no es de MAQSOL, rentada a un tercero para cubrir a un cliente.</p>

        <div style={S.grid3}>
          <div><label style={S.label}>TIPO DE EQUIPO</label>
            {modoNuevoTipoForm?(<div style={{display:'flex',gap:8}}><input style={S.input} autoFocus placeholder="Ej. Excavadora" value={nuevoTipoForm} onChange={ev=>setNuevoTipoForm(ev.target.value)}/><button className="btn-sys" style={S.btnVerde} onClick={agregarTipoDesdeForm}>Guardar</button><button className="btn-sys" style={S.btnGris} onClick={()=>setModoNuevoTipoForm(false)}>✕</button></div>)
            :(<select style={S.input} value={form.tipo} onChange={ev=>cambiarTipoForm(ev.target.value)}><option value="">Selecciona un tipo</option>{tipos.map(t=><option key={t}>{t}</option>)}<option value="__nuevo__">+ Agregar tipo nuevo</option></select>)}
          </div>
          <div><label style={S.label}>MARCA</label><input style={S.input} value={form.marca} onChange={ev=>setForm({...form,marca:ev.target.value})}/></div>
          <div><label style={S.label}>MODELO</label><input style={S.input} value={form.modelo} onChange={ev=>setForm({...form,modelo:ev.target.value})}/></div>
        </div>

        <div style={S.grid3}>
          <div><label style={S.label}>SERIE</label><input style={S.input} value={form.serie} onChange={ev=>setForm({...form,serie:ev.target.value})}/></div>
          <div><label style={S.label}>UBICACIÓN / OBRA</label><input style={S.input} value={form.ubicacion} onChange={ev=>setForm({...form,ubicacion:ev.target.value})}/></div>
          <div><label style={S.label}>ESTADO</label><select style={S.input} value={form.estado} onChange={ev=>setForm({...form,estado:ev.target.value})}><option>Reservado</option><option>Rentado</option><option>Devuelto</option></select></div>
        </div>
        <div style={{marginBottom:14,display:'flex',alignItems:'center',gap:12}}>
          <label style={{...S.label,margin:0}}>RENOVADA</label>
          <label className="chk-sys">
            <input type="checkbox" checked={!!form.renovada} onChange={ev=>setForm({...form,renovada:ev.target.checked})} />
            <span className="checkmark"></span>
            <span style={{fontSize:13,color:form.renovada?'#2e7d32':'#777',fontWeight:700}}>{form.renovada?'Sí, esta renta fue renovada':'No renovada'}</span>
          </label>
        </div>

        <h3 style={{fontSize:15,fontWeight:800,margin:'8px 0 10px',color:VINO}}>Proveedor (de quién lo subarrendamos)</h3>
        <div style={S.grid3}>
          <div><label style={S.label}>PROVEEDOR</label>
            {modoNuevoProveedor?(<div style={{display:'flex',gap:8}}><input style={S.input} autoFocus placeholder="Nombre de la empresa" value={nuevoProveedor} onChange={ev=>setNuevoProveedor(ev.target.value)}/><button className="btn-sys" style={S.btnVerde} onClick={agregarProveedor}>Guardar</button><button className="btn-sys" style={S.btnGris} onClick={()=>setModoNuevoProveedor(false)}>✕</button></div>)
            :(<select style={S.input} value={form.proveedor} onChange={ev=>cambiarProveedor(ev.target.value)}><option value="">Selecciona un proveedor</option>{proveedores.map(p=><option key={p}>{p}</option>)}<option value="__nuevo__">+ Agregar proveedor</option></select>)}
          </div>
          <div><label style={S.label}>CONTACTO</label><input style={S.input} value={form.contactoProveedor} onChange={ev=>setForm({...form,contactoProveedor:ev.target.value})}/></div>
          <div><label style={S.label}>TELÉFONO</label><input style={S.input} value={form.telProveedor} onChange={ev=>setForm({...form,telProveedor:ev.target.value})}/></div>
        </div>

        <h3 style={{fontSize:15,fontWeight:800,margin:'8px 0 10px',color:VINO}}>Cliente y fechas</h3>
        <div style={S.grid3}>
          <div><label style={S.label}>CLIENTE ASIGNADO</label><input style={S.input} value={form.cliente} onChange={ev=>setForm({...form,cliente:ev.target.value})} placeholder="A quién se le renta"/></div>
          <div><label style={S.label}>FECHA INICIO</label><CampoFecha  style={S.input} value={form.fechaInicio} onChange={ev=>{const v=ev.target.value;const dias=diasDePeriodo(form.periodoRenta);setForm({...form,fechaInicio:v,...(dias?{fechaFinEstimada:finDePeriodo(v,dias)}:{})})}}/></div>
          <div><label style={S.label}>FECHA FIN ESTIMADA</label><CampoFecha  style={S.input} value={form.fechaFinEstimada} onChange={ev=>setForm({...form,fechaFinEstimada:ev.target.value,periodoRenta:'manual'})}/></div>
        </div>
        <div style={{margin:'-2px 0 14px'}}>
          <label style={S.label}>PERIODO DE RENTA</label>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            {PERIODOS_RENTA.map(pr=>{const activo=(form.periodoRenta||'')===pr.clave;return(
              <button key={pr.clave} type="button" onClick={()=>setForm(f=>({...f,periodoRenta:pr.clave,...(pr.dias&&f.fechaInicio?{fechaFinEstimada:finDePeriodo(f.fechaInicio,pr.dias)}:{})}))}
                style={{padding:'8px 14px',border:'2px solid #111',borderRadius:4,cursor:'pointer',fontWeight:700,fontSize:13,lineHeight:1.2,textAlign:'left',background:activo?'#111':'#fff',color:activo?'#fff':'#111',boxShadow:activo?'none':'2px 2px 0 #111'}}>
                {pr.etiqueta}{pr.detalle&&<span style={{display:'block',fontSize:11,fontWeight:500,opacity:.75}}>{pr.detalle}</span>}
              </button>)})}
          </div>
          {diasDePeriodo(form.periodoRenta)&&form.fechaInicio&&<div style={{fontSize:12.5,color:'#555',marginTop:6}}>Termina el <b>{new Date(finDePeriodo(form.fechaInicio,diasDePeriodo(form.periodoRenta))+'T00:00:00').toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</b> ({diasDePeriodo(form.periodoRenta)} {diasDePeriodo(form.periodoRenta)===1?'día':'días'} contando el de inicio)</div>}
          {diasDePeriodo(form.periodoRenta)&&!form.fechaInicio&&<div style={{fontSize:12.5,color:'#c62828',marginTop:6}}>Pon la fecha de inicio para calcular la fecha fin.</div>}
        </div>

        <h3 style={{fontSize:15,fontWeight:800,margin:'8px 0 10px',color:VINO}}>Mantenimiento</h3>
        <div style={S.grid3}>
          <div><label style={S.label}>ÚLTIMO MANTTO</label><CampoFecha  style={S.input} value={form.ultimoMantto} onChange={ev=>setForm({...form,ultimoMantto:ev.target.value})}/></div>
          <div><label style={S.label}>PRÓXIMO MANTTO</label><CampoFecha  style={S.input} value={form.proximoMantto} onChange={ev=>setForm({...form,proximoMantto:ev.target.value})}/></div>
          <div><label style={S.label}>REALIZADO POR</label><input style={S.input} value={form.realizadoPor} onChange={ev=>setForm({...form,realizadoPor:ev.target.value})} placeholder="Técnico o empresa que lo hizo"/></div>
        </div>
        <div style={{marginBottom:14}}>
          <label style={S.label}>LINK DEL REPORTE FOTOGRÁFICO (nube)</label>
          <div style={{display:'flex',gap:8}}>
            <input style={S.input} value={form.linkReporte} onChange={ev=>setForm({...form,linkReporte:ev.target.value})} placeholder="Pega aquí el enlace de OneDrive, Drive, etc."/>
            {form.linkReporte.trim()&&<a href={linkSeguro(form.linkReporte)} target="_blank" rel="noopener noreferrer" style={{...S.btnGris,textDecoration:'none',whiteSpace:'nowrap',display:'inline-flex',alignItems:'center'}}>Abrir</a>}
          </div>
        </div>

        <div style={{marginBottom:20}}><label style={S.label}>NOTAS</label><textarea style={{...S.input,minHeight:70,resize:'vertical'}} value={form.notas} onChange={ev=>setForm({...form,notas:ev.target.value})}/></div>

        <div style={{display:'flex',justifyContent:'flex-end',gap:10}}><button className="btn-sys" style={S.btnGris} onClick={()=>setModal(false)}>Cancelar</button><button className="btn-sys" style={S.btn} onClick={guardarForm}>Guardar</button></div>
      </div></div>)}

    </div></div>
  )
}
