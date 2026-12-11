export default function DashboardLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-lg bg-slate-200" />
          <div className="h-4 w-64 rounded-md bg-slate-200" />
        </div>
        <div className="h-9 w-28 rounded-lg bg-slate-200" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-24 rounded-xl border border-slate-200 bg-white p-6" />
        <div className="h-24 rounded-xl border border-slate-200 bg-white p-6" />
      </div>

      <div className="space-y-3">
        <div className="h-5 w-32 rounded bg-slate-200" />
        <div className="h-16 rounded-xl border border-slate-200 bg-white" />
        <div className="h-16 rounded-xl border border-slate-200 bg-white" />
      </div>

      <div className="space-y-3">
        <div className="h-5 w-40 rounded bg-slate-200" />
        <div className="h-16 rounded-xl border border-slate-200 bg-white" />
        <div className="h-16 rounded-xl border border-slate-200 bg-white" />
      </div>
    </div>
  );
}
