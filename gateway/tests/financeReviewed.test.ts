import {describe,expect,it} from 'vitest';
import {readReviewedFinance} from '../src/financeReviewed.js';

const now=new Date('2026-12-13T22:45:00Z');
const fixture=()=>({
 version:1,cash:{from:'2026-01-01',through:'2026-12-11',reviewedAt:'2026-12-12T00:00:00Z',
  collectionsCents:50_000,directCostsAndCommissionsCents:20_000,fixedOverheadCents:12_000,variableOverheadCents:3_000},
 float:{reviewedAt:'2026-12-13T22:00:00Z',eligibleJobs:2,jobs:[
  {number:'1',stage:'Approved',group:'Builder',receiptsCents:2000,paidCostsCents:10000},
  {number:'2',stage:'Invoiced',group:'Homeowner',receiptsCents:20000,paidCostsCents:0},
 ]},
});
const read=(x:unknown)=>readReviewedFinance(JSON.stringify(x),now);
describe('reviewed cash and operational float',()=>{
 it('calculates in cents and does not use another job’s surplus to offset float',()=>{
  const r=read(fixture());
  expect(r?.cash.operatingProfitCents).toBe(15000);
  expect(r?.cash.overheadCents).toBe(15000);
  expect(r?.float?.totalCents).toBe(8000);
  expect(r?.float?.groups).toEqual({Builder:8000,Homeowner:0});
 });
 it('withholds company float on incomplete coverage',()=>{
  const x=fixture();x.float.eligibleJobs=3;
  expect(read(x)?.float).toMatchObject({verifiedJobs:2,eligibleJobs:3,totalCents:null,partialSubtotalCents:8000});
 });
 it('uses the Eastern calendar boundary for YTD and flags stale float',()=>{
  const x=fixture();
  expect(readReviewedFinance(JSON.stringify(x),new Date('2027-01-01T04:59:59Z'))?.cash.currentYear).toBe(true);
  const january=readReviewedFinance(JSON.stringify(x),new Date('2027-01-01T05:00:00Z'));
  expect(january?.cash).toMatchObject({reportingYear:2026,currentYear:false});
  expect(january?.float?.stale).toBe(true);
 });
 it('rejects duplicate jobs, future snapshots and invalid periods',()=>{
  const x=fixture();x.float.jobs[1]!.number='1';expect(read(x)).toBeNull();
  const future=fixture();future.cash.through='2027-01-01';expect(read(future)).toBeNull();
  const invalid=fixture();invalid.cash.directCostsAndCommissionsCents=10.5;expect(read(invalid)).toBeNull();
  expect(read(null)).toBeNull();
 });
});

import {loginForTestCookie,startTestGateway,TEST_ORIGIN} from './helpers/testGateway.js';
it('serves the reviewed summary only through an owner session and does not proxy writes',async()=>{
 const snapshot=fixture();
 snapshot.cash={...snapshot.cash,from:'2020-01-01',through:'2020-12-11',reviewedAt:'2020-12-12T00:00:00Z'};
 snapshot.float.reviewedAt='2020-12-13T22:00:00Z';
 const g=await startTestGateway({financeReviewedSnapshot:JSON.stringify(snapshot)});
 try{
  const url=`http://127.0.0.1:${g.port}/api/finance/reviewed-summary`;
  expect((await fetch(url)).status).toBe(401);
  const headers={cookie:await loginForTestCookie(g.port),origin:TEST_ORIGIN};
  const res=await fetch(url,{headers});
  expect(res.status).toBe(200);expect(res.headers.get('cache-control')).toBe('private, no-store');
  const summary=await res.json();expect(summary).toMatchObject({cash:{operatingProfitCents:15000},float:{totalCents:8000}});
  expect(summary).not.toHaveProperty('float.jobs');
  expect((await fetch(url,{headers:{...headers,origin:'https://invalid.example'}})).status).toBe(403);
  expect((await fetch(url,{headers,method:'POST'})).status).toBe(404);
 }finally{await g.close();}
});
