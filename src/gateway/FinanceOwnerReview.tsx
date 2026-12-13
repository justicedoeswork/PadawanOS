const reviewUrl = 'https://justice-exteriors-finance-review.wigglychalet9.chatgpt.site';

export function FinanceOwnerReview({expanded = false}: {expanded?: boolean}) {
 return <section className="finance-actions" aria-label="Finance decisions">
  <header><div><p className="gw-finance-eyebrow">Your next actions</p><h2>Needs your input</h2></div></header>
  <p>Finance Review is the single list for decisions I need from you. Your answers stay with the original item.</p>
  {expanded&&<p>Unverified records, possible duplicates and pending payments stay separate from decisions you can resolve.</p>}
  <a href={reviewUrl} target="_blank" rel="noopener noreferrer">Open private Finance Review ↗</a>
 </section>;
}
