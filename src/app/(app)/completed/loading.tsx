export default function CompletedLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-48 rounded-lg bg-slate-200" />
      <div className="h-24 rounded-xl border border-slate-200 bg-white" />
      <div className="space-y-3">
        <div className="h-20 rounded-xl border border-slate-200 bg-white" />
        <div className="h-20 rounded-xl border border-slate-200 bg-white" />
        <div className="h-20 rounded-xl border border-slate-200 bg-white" />
      </div>
    </div>
  );
}
