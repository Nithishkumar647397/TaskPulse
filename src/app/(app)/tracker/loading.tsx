export default function TrackerLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-48 rounded-lg bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="h-28 rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 rounded-xl border border-slate-200 bg-white" />
      </div>
      <div className="h-36 rounded-xl border border-slate-200 bg-white" />
      <div className="h-56 rounded-xl border border-slate-200 bg-white" />
      <div className="h-64 rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}
