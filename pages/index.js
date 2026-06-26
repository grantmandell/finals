import { useState, useEffect, useCallback } from 'react'
import Head from 'next/head'

// FMCSA Company Census — data.transportation.gov
// Strategy: pull latest records by highest dot_number (newest = highest),
// filter everything client-side to avoid SoQL type errors.
// Only server-side filter: phy_state (text, safe) and status_code (text, safe)
const ENDPOINT = 'https://data.transportation.gov/resource/az4n-8mr2.json'

const OP_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'A',   label: 'Interstate' },
  { id: 'B',   label: 'Intrastate HM' },
  { id: 'C',   label: 'Intrastate Non-HM' },
]
const FLEET_OPTIONS = [
  { v: 0,  l: 'Any size' },
  { v: 5,  l: '5+ units' },
  { v: 10, l: '10+ units' },
  { v: 25, l: '25+ units' },
  { v: 50, l: '50+ units' },
]
const US_STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID',
  'IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE',
  'NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN',
  'TX','UT','VT','VA','WA','WV','WI','WY']

// add_date is integer YYYYMMDD — parse and display
function parseDOTDate(n) {
  if (!n) return null
  const s = String(Math.floor(Number(n))).padStart(8,'0')
  const dt = new Date(`${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}T00:00:00`)
  return isNaN(dt.getTime()) ? null : dt
}
function fmtDate(n) {
  const d = parseDOTDate(n)
  return d ? d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) : '—'
}
function daysAgo(n) {
  const d = parseDOTDate(n)
  return d ? Math.max(0,Math.floor((Date.now()-d.getTime())/86400000)) : null
}
function opLabel(c) {
  return {A:'Interstate',B:'Intrastate HM',C:'Intrastate Non-HM',D:'Intrastate Non-HM'}[c]||c||'—'
}

const Spin = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" style={{animation:'spin .65s linear infinite'}}>
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/>
    <path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/>
    <path d="M8 16H3v5"/>
  </svg>
)
const Dl = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
)
const Ext = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
    <polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
  </svg>
)
const SearchIco = () => (
  <svg className="sico" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
    <circle cx="6.5" cy="6.5" r="4.5"/><path d="m10.5 10.5 3 3"/>
  </svg>
)

function DayBadge({ n }) {
  const a = daysAgo(n)
  if (a===null) return null
  if (a<=7)  return <span className="dp dp-new">{a===0?'Today':`${a}d ago`}</span>
  if (a<=30) return <span className="dp dp-mid">{a}d ago</span>
  return <span className="dp dp-old">{a}d ago</span>
}

export default function Dashboard() {
  const [records,  setRecords]  = useState([])
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState(null)
  const [rawError, setRawError] = useState(null)
  const [search,   setSearch]   = useState('')
  const [opFilt,   setOpFilt]   = useState('all')
  const [minFleet, setMinFleet] = useState(5)
  const [stateFilt,setStateFilt]= useState('')
  const [lastUp,   setLastUp]   = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    setRawError(null)
    try {
      // ONLY safe text comparisons server-side
      // dot_number is numeric — order DESC to get newest first
      // All other filters done client-side
      const params = new URLSearchParams({
        '$select': 'dot_number,legal_name,dba_name,phone,add_date,power_units,total_drivers,carrier_operation,phy_city,phy_state,phy_zip,status_code',
        '$order':  'dot_number DESC',
        '$limit':  '1000',
        '$where':  `status_code = 'A'`,
      })

      // Only add state filter if selected (safe text)
      if (stateFilt) {
        params.set('$where', `status_code = 'A' AND phy_state = '${stateFilt}'`)
      }

      const res = await fetch(`${ENDPOINT}?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(25000),
      })
      const txt = await res.text()
      if (!res.ok) {
        setRawError(txt.slice(0, 300))
        throw new Error(`HTTP ${res.status}`)
      }
      const data = JSON.parse(txt)
      setRecords(Array.isArray(data) ? data : [])
      setLastUp(new Date())
    } catch(e) {
      setError(e.message)
      setRecords([])
    } finally {
      setLoading(false)
    }
  }, [stateFilt])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const t = setInterval(load, 10*60*1000)
    return () => clearInterval(t)
  }, [load])

  // All filtering client-side
  const filtered = records.filter(r => {
    // Fleet size
    if (minFleet > 0 && (parseInt(r.power_units)||0) < minFleet) return false
    // Operation type
    if (opFilt !== 'all' && r.carrier_operation !== opFilt) return false
    // Text search
    if (search) {
      const s = search.toLowerCase()
      if (!(r.legal_name||'').toLowerCase().includes(s) &&
          !(r.dba_name||'').toLowerCase().includes(s) &&
          !(r.phone||'').includes(s) &&
          !(r.phy_city||'').toLowerCase().includes(s) &&
          !(r.phy_state||'').toLowerCase().includes(s)) return false
    }
    return true
  })

  const withPhone = filtered.filter(r=>(r.phone||'').replace(/\D/g,'').length>=7).length
  const withEmail = 0 // not in select — field may not exist
  const thisWeek  = filtered.filter(r=>{ const a=daysAgo(r.add_date); return a!==null&&a<=7 }).length
  const avgFleet  = filtered.length
    ? Math.round(filtered.reduce((a,r)=>a+(parseInt(r.power_units)||0),0)/filtered.length)
    : 0

  function exportCSV() {
    const h = ['DOT#','Company','DBA','Phone','Added','Fleet','Drivers','Operation','City','State','ZIP']
    const rows = filtered.map(r=>[
      r.dot_number,r.legal_name,r.dba_name,r.phone,
      fmtDate(r.add_date),r.power_units,r.total_drivers,
      opLabel(r.carrier_operation),r.phy_city,r.phy_state,r.phy_zip
    ].map(v=>`"${String(v||'').replace(/"/g,'""')}"`).join(','))
    const blob = new Blob([[h.join(','),...rows].join('\n')],{type:'text/csv'})
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `omen-fmcsa-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
  }

  return (
    <>
      <Head>
        <title>Omen — FMCSA Fleet Leads</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <main className="app">
        <div className="hdr">
          <div className="hdr-top">
            <div>
              <h1>FMCSA fleet leads <em>— Omen</em></h1>
              <p className="hdr-sub">
                New DOT registrations · newest first · phone included · auto-refreshes every 10 min
                {lastUp && ` · ${lastUp.toLocaleTimeString()}`}
              </p>
            </div>
            <span className="live"><span className="ldot"/>Live</span>
          </div>

          <div className="frow" style={{marginBottom:'0.6rem'}}>
            <span className="flbl">Operation:</span>
            {OP_OPTIONS.map(o=>(
              <button key={o.id} className={`fpill${opFilt===o.id?' on':''}`}
                onClick={()=>setOpFilt(o.id)}>{o.label}</button>
            ))}
          </div>
          <div className="frow">
            <span className="flbl">Min fleet:</span>
            {FLEET_OPTIONS.map(f=>(
              <button key={f.v} className={`fpill${minFleet===f.v?' on':''}`}
                onClick={()=>setMinFleet(f.v)}>{f.l}</button>
            ))}
          </div>
        </div>

        <div className="stats">
          {[
            {l:'Showing',    v:filtered.length},
            {l:'New this week',v:thisWeek},
            {l:'With phone', v:withPhone},
            {l:'Avg fleet',  v:avgFleet},
            {l:'Loaded',     v:records.length},
          ].map(s=>(
            <div key={s.l} className="stat">
              <div className="sl">{s.l}</div>
              <div className="sv">{loading?'—':s.v}</div>
            </div>
          ))}
        </div>

        <div className="ctrl">
          <div className="srch">
            <SearchIco/>
            <input type="text" placeholder="Search company, city, state..."
              value={search} onChange={e=>setSearch(e.target.value)}/>
          </div>
          <select className="sel" value={stateFilt} onChange={e=>setStateFilt(e.target.value)}>
            <option value="">All states</option>
            {US_STATES.map(s=><option key={s}>{s}</option>)}
          </select>
          <button className="btn btn-p" onClick={load} disabled={loading}>
            {loading ? <Spin/> : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>}
            {loading ? 'Loading...' : 'Refresh'}
          </button>
          <button className="btn" onClick={exportCSV} disabled={loading||!filtered.length}>
            <Dl/> Export CSV
          </button>
        </div>

        {error && (
          <div className="errs">
            <div className="err">
              ⚠ {error}
              {rawError && <div style={{marginTop:4,fontSize:11,opacity:.7}}>{rawError}</div>}
            </div>
          </div>
        )}

        <div className="tw">
          <table>
            <thead>
              <tr>
                <th style={{width:'22%'}}>Company</th>
                <th style={{width:'18%'}}>Phone</th>
                <th style={{width:'15%'}} className="hm">Location</th>
                <th style={{width:'8%'}}>Fleet</th>
                <th style={{width:'13%'}}>Operation</th>
                <th style={{width:'12%'}}>Registered</th>
                <th style={{width:'12%'}}>Find</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr className="srow"><td colSpan={7}><span className="sp"/>Loading FMCSA registrations…</td></tr>
              ) : error ? (
                <tr className="srow"><td colSpan={7}>Failed to load — see error above.</td></tr>
              ) : filtered.length===0 ? (
                <tr className="srow"><td colSpan={7}>
                  {records.length===0
                    ? 'No data loaded yet — click Refresh.'
                    : 'No matches — try lowering the minimum fleet size or changing operation type.'}
                </td></tr>
              ) : filtered.map((r,i)=>{
                const phone = r.phone||''
                const hasPhone = phone.replace(/\D/g,'').length>=7
                const loc = [r.phy_city,r.phy_state,r.phy_zip].filter(Boolean).join(', ')
                return (
                  <tr key={r.dot_number||i}>
                    <td>
                      <div className="co-name">{r.legal_name||'—'}</div>
                      {r.dba_name&&r.dba_name!==r.legal_name&&
                        <div className="co-addr">DBA: {r.dba_name}</div>}
                      {r.dot_number&&<div className="co-dot">DOT #{r.dot_number}</div>}
                    </td>
                    <td>
                      {hasPhone
                        ? <a href={`tel:${phone}`} className="cph">{phone}</a>
                        : <span className="cno">No phone on file</span>}
                    </td>
                    <td className="hm"><div className="co-addr">{loc||'—'}</div></td>
                    <td>
                      <div className="fleet-val">{r.power_units||'—'}</div>
                      <div className="fleet-sub">{r.total_drivers||0} drivers</div>
                    </td>
                    <td>
                      <span className={`op-pill ${r.carrier_operation==='A'?'op-inter':r.carrier_operation==='B'?'op-haz':'op-intra'}`}>
                        {opLabel(r.carrier_operation)}
                      </span>
                    </td>
                    <td>
                      <div className="date-val">{fmtDate(r.add_date)}</div>
                      <DayBadge n={r.add_date}/>
                    </td>
                    <td>
                      <div style={{display:'flex',flexDirection:'column',gap:4}}>
                        <a href={`https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string=${r.dot_number}`}
                          target="_blank" rel="noopener noreferrer" className="btn" style={{fontSize:11,padding:'3px 8px'}}>
                          <Ext/> FMCSA
                        </a>
                        <a href={`https://www.google.com/search?q=${encodeURIComponent((r.legal_name||'')+' '+(r.phy_city||'')+' '+(r.phy_state||''))}`}
                          target="_blank" rel="noopener noreferrer" className="btn" style={{fontSize:11,padding:'3px 8px'}}>
                          <Ext/> Google
                        </a>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="ftr">
          <span className="fct">
            {!loading&&`${filtered.length} shown of ${records.length} loaded · ${withPhone} with phone · avg ${avgFleet} units`}
          </span>
          <button className="btn" onClick={exportCSV} disabled={loading||!filtered.length}>
            <Dl/> Export CSV
          </button>
        </div>
      </main>
    </>
  )
}
