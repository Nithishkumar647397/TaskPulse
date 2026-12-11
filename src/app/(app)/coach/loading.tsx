export default function CoachLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-36 rounded-lg bg-slate-200" />
          <div className="h-4 w-56 rounded-md bg-slate-200" />
        </div>
        <div className="h-10 w-28 rounded-lg bg-slate-200" />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="h-20 rounded-xl border border-slate-200 bg-white" />
        <div className="h-20 rounded-xl border border-slate-200 bg-white" />
        <div className="h-20 rounded-xl border border-slate-200 bg-white" />
      </div>

      <div className="h-52 rounded-xl border border-slate-200 bg-white" />
      <div className="h-48 rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}
