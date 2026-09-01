import { Lock, Zap } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface UpgradeBannerProps {
  feature?: string;
  featureLabel?: string;
}

export default function UpgradeBanner({ featureLabel }: UpgradeBannerProps) {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface-card p-8 text-center shadow-sm space-y-6">
        <div className="flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-500/10">
            <Lock className="h-8 w-8 text-amber-600 dark:text-amber-400" />
          </div>
        </div>

        <div>
          <h2 className="text-xl font-bold text-text-primary">
            {featureLabel
              ? `${featureLabel} requires an upgrade`
              : "Feature not available on your plan"}
          </h2>
          <p className="mt-2 text-sm text-text-muted">
            Upgrade to a paid plan to unlock this feature and get access to the
            full suite of tools.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/settings?tab=billing")}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-brand-hover"
        >
          <Zap className="h-4 w-4" />
          Upgrade now
        </button>

        <button
          type="button"
          onClick={() => navigate(-1)}
          className="text-sm text-text-muted hover:text-text-primary hover:underline"
        >
          Go back
        </button>
      </div>
    </div>
  );
}
