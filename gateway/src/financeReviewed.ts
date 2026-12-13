import {z} from 'zod';

const cents=z.number().int().min(0).max(1_000_000_000_000);
const day=z.iso.date();
const checkedAt=z.iso.datetime({offset:true});
const stages=z.enum(['Approved','Completed','Invoiced']);
const grouping=z.enum(['Builder','Homeowner','Residential','Commercial','Insurance','Other']);
const schema=z.strictObject({
 version:z.literal(1),
 cash:z.strictObject({
  from:day,through:day,reviewedAt:checkedAt,collectionsCents:cents,directCostsAndCommissionsCents:cents,
  fixedOverheadCents:cents,variableOverheadCents:cents,
 }),
 float:z.strictObject({
  reviewedAt:checkedAt,eligibleJobs:z.number().int().nonnegative(),
  jobs:z.array(z.strictObject({
   number:z.string().regex(/^\d{1,10}$/),stage:stages,group:grouping,
   receiptsCents:cents.nullable(),paidCostsCents:cents.nullable(),
  })).max(2000),
 }).nullable(),
});

export function readReviewedFinance(raw:string|null|undefined,now=new Date()){
 if(!raw||Buffer.byteLength(raw)>256_000)return null;
 try{
  const d=schema.parse(JSON.parse(raw));
  const {cash,float}=d;
  const easternDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  if(cash.from!==cash.through.slice(0,4)+'-01-01'||cash.from>cash.through||cash.through>easternDay||Date.parse(cash.reviewedAt)>now.getTime())return null;
  if(float&&(float.jobs.length>float.eligibleJobs||new Set(float.jobs.map(j=>j.number)).size!==float.jobs.length||Date.parse(float.reviewedAt)>now.getTime()))return null;
  const reviewedJobs=float?.jobs.filter(j=>j.receiptsCents!==null&&j.paidCostsCents!==null)??[];
  const total=reviewedJobs.reduce((n,j)=>n+Math.max(0,j.paidCostsCents!-j.receiptsCents!),0);
  const overheadCents=cash.fixedOverheadCents+cash.variableOverheadCents;
  return {cash:{...cash,reportingYear:Number(cash.through.slice(0,4)),currentYear:cash.through.slice(0,4)===easternDay.slice(0,4),overheadCents,operatingProfitCents:cash.collectionsCents-cash.directCostsAndCommissionsCents-overheadCents},
   float:float?{
    reviewedAt:float.reviewedAt,stale:now.getTime()-Date.parse(float.reviewedAt)>26*60*60*1000,eligibleJobs:float.eligibleJobs,verifiedJobs:reviewedJobs.length,
    totalCents:reviewedJobs.length===float.eligibleJobs?total:null,
    partialSubtotalCents:reviewedJobs.length?total:null,
    groups:Object.fromEntries([...new Set(reviewedJobs.map(j=>j.group))].map(group=>[group,reviewedJobs.filter(j=>j.group===group).reduce((n,j)=>n+Math.max(0,j.paidCostsCents!-j.receiptsCents!),0)])),
   }:null,
  };
 }catch{return null;}
}
