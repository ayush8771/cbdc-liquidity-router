import { Notice } from "../components/ui/Notice";

/** Shown on every page that renders preview data, so it is never mistaken for real results. */
export function PreviewNotice() {
  return (
    <Notice title="Preview data — illustrative, not from the API">
      This screen is running on a stand-in for the engine, so nothing is sent to the API and no value here was
      produced by it. Switch to the live app for results from the Application API; those are simulated too.
    </Notice>
  );
}
