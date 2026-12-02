import ErrorState from "../../components/ui/ErrorState";
import Loader from "../../components/ui/Loader";
import { useApiData } from "../../hooks/useApiData";
import { loadApplicantWorkspace } from "../../services/applicantPortalApi";

/**
 * Loads the signed-in applicant's real records once and renders the page with them:
 *   <ApplicantGate>{(data, reload) => <Page data={data} reload={reload} />}</ApplicantGate>
 * While loading it shows the shared loader; on failure the shared error state (never sample data).
 */
export function ApplicantGate({ children }) {
  const resource = useApiData(() => loadApplicantWorkspace(), "applicant-workspace");
  if (resource.error) {
    return <ErrorState title="Could not load your application" description={resource.error.message} onRetry={resource.reload} />;
  }
  if (resource.loading || !resource.data) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <Loader label="Loading your application..." />
      </div>
    );
  }
  return children(resource.data, resource.reload);
}
