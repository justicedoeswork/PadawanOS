import {useEffect,useState} from 'react';

type ReviewedSummary={
 cash:{from:string;through:string;reviewedAt:string;reportingYear:number;currentYear:boolean;collectionsCents:number;directCostsAndCommissionsCents:number;
  fixedOverheadCents:number;variableOverheadCents:number;overheadCents:number;operatingProfitCents:number};
 float:{reviewedAt:string;stale:boolean;eligibleJobs:number;verifiedJobs:number;totalCents:number|null;partialSubtotalCents:number|null;groups:Record<string,number>}|null;
};
const money=(cents:number|null)=>cents===null?'Not available':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const date=(d:string)=>new Date(d).toLocaleDateString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric'});
export function FinanceReviewedSummaryView({report,unavailable=false}:{report:ReviewedSummary|null;unavailable?:boolean}){
 if(!report)return <section className="fd-panel" aria-label="Reviewed cash profit and job float"><h3>Reviewed cash profit and job float</h3>
  <p role="status">{unavailable?'No verified snapshot is available. The job forecast below is not a substitute for cash profit or float.':'Loading the latest reviewed snapshot…'}</p></section>;
 const {cash,float}=report;
 const margin=cash.collectionsCents>0?(100*cash.operatingProfitCents/cash.collectionsCents).toFixed(1):null;
 return <div className="fd-grid" aria-label="Reviewed financial position">
  {unavailable&&<p className="fd-warning" role="status">Could not refresh. Showing the last reviewed figures and their dates.</p>}
  <section className="fd-panel"><p className="fd-kicker">{cash.currentYear?'Cash-based YTD':'Reviewed '+cash.reportingYear+' cash'} · through {date(cash.through+'T12:00:00Z')}</p><h3>Operating profit</h3>
   <div className="fd-scenario"><strong>{money(cash.operatingProfitCents)}</strong>{margin!==null&&<span>{margin}% of collections</span>}</div>
   <dl>
    <dt>Customer collections</dt><dd>{money(cash.collectionsCents)}</dd>
    <dt>Direct job costs and commissions</dt><dd>{money(cash.directCostsAndCommissionsCents)}</dd>
    <dt>Business overhead</dt><dd>{money(cash.overheadCents)}</dd>
    <dt>Fixed overhead</dt><dd>{money(cash.fixedOverheadCents)}</dd>
    <dt>Variable overhead</dt><dd>{money(cash.variableOverheadCents)}</dd>
   </dl>
   <p>Before owner payroll, taxes, financing and equipment. Not a finalized QuickBooks P&amp;L.</p>
   <details><summary>What counts?</summary><p>Reviewed business receipts and costs only. Internal transfers, card repayments, pending holds, personal and rental activity, and unresolved classifications are not counted. Match bank, card and CRM records without adding the same item twice.</p></details>
  </section>
  <section className="fd-panel"><p className="fd-kicker">BlackCat Payments{float?' · '+date(float.reviewedAt):''}</p><h3>Job float</h3>
   <div className="fd-scenario"><strong>{money(float?.totalCents??null)}</strong>{float&&<span>{float.verifiedJobs} of {float.eligibleJobs} jobs verified</span>}</div>
   {float?.stale&&<p role="status">This is the last reviewed float, not a current balance.</p>}
   {float?.totalCents===null&&float.partialSubtotalCents!==null&&<p>Verified jobs only: {money(float.partialSubtotalCents)}. Not a company-wide total.</p>}
   {float&&<dl>{Object.entries(float.groups).map(([group,value])=><div key={group}><dt>{group}</dt><dd>{money(value)}</dd></div>)}</dl>}
   <p>Paid, submitted or issued job costs less recorded customer receipts, floored at zero per job. Includes Approved, Completed and Invoiced jobs. Unpaid bills and internal transfers do not count. This does not measure bank clearance.</p>
  </section>
 </div>;
}
export function FinanceReviewedSummary(){
 const [report,setReport]=useState<ReviewedSummary|null>(null),[unavailable,setUnavailable]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();let busy=false;
  async function load(){
   if(busy||controller.signal.aborted)return;busy=true;
   try{const r=await fetch('/api/finance/reviewed-summary',{credentials:'same-origin',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
    if(!r.ok)throw Error();const d=await r.json() as ReviewedSummary;
    if(!controller.signal.aborted){setReport(d);setUnavailable(false);}
   }catch{if(!controller.signal.aborted)setUnavailable(true);}finally{busy=false;}
  }
  void load();const timer=setInterval(()=>void load(),60_000);
  return()=>{controller.abort();clearInterval(timer);};
 },[]);
 return <FinanceReviewedSummaryView report={report} unavailable={unavailable}/>;
}
