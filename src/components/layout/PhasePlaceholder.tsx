import Link from "next/link";
import { Layers } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";

interface PhasePlaceholderProps {
  title: string;
  phase: string;
  description: string;
}

export function PhasePlaceholder({
  title,
  phase,
  description,
}: PhasePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {title}
        </h1>
      </div>

      <Card>
        <CardContent className="flex flex-col items-center py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
            <Layers className="h-6 w-6" aria-hidden="true" />
          </div>
          <span className="mt-4 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Scheduled for {phase}
          </span>
          <p className="mt-3 max-w-md text-sm text-slate-600">{description}</p>
          <Link
            href="/profile"
            className="mt-6 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Go to Profile
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
