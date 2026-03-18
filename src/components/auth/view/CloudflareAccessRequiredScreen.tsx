import AuthScreenLayout from './AuthScreenLayout';

type CloudflareAccessRequiredScreenProps = {
  errorMessage?: string | null;
};

export default function CloudflareAccessRequiredScreen({
  errorMessage,
}: CloudflareAccessRequiredScreenProps) {
  return (
    <AuthScreenLayout
      title="Cloudflare Access Required"
      description="This installation is configured to trust Cloudflare Access for authentication."
      footerText="Open the protected hostname rather than a direct localhost or LAN URL."
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <p>{errorMessage || 'No valid Cloudflare Access identity was attached to this request.'}</p>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full rounded-md bg-blue-600 px-4 py-2 font-medium text-white transition-colors duration-200 hover:bg-blue-700"
        >
          Retry
        </button>
      </div>
    </AuthScreenLayout>
  );
}
