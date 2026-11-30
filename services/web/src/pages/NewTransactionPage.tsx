import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDataMode } from "../api/dataMode";
import { useAuth } from "../auth/AuthContext";
import { MandatoryLabel } from "../components/labels/MandatoryLabel";
import { Notice } from "../components/ui/Notice";
import { PageHeading } from "../components/ui/PageHeading";
import { StatusIndicator } from "../components/ui/StatusIndicator";
import { CorridorGlobePanel } from "../features/newTransaction/CorridorGlobePanel";
import { withoutChangedErrors } from "../features/newTransaction/formErrors";
import { JourneyTracker } from "../features/newTransaction/JourneyTracker";
import { ReferenceStatus } from "../features/newTransaction/ReferenceStatus";
import { ResultPanel } from "../features/newTransaction/ResultPanel";
import { describeUncertain, submitTransaction } from "../features/newTransaction/submitApi";
import { useLiveReference } from "../features/newTransaction/useReference";
import { TransactionForm } from "../features/newTransaction/TransactionForm";
import type {
  FieldErrors,
  FormErrorView,
  FormValues,
  LiveSubmitResult,
  ReferenceData,
} from "../features/newTransaction/types";
import { describeFailure, initialValues, validateForm } from "../features/newTransaction/validate";
import { NO_LIQUIDITY_CARRY_OVER } from "../lib/labels";
import { readMockFailure, submitPreviewTransaction } from "../preview/mockSubmit";
import { PREVIEW_REFERENCE } from "../preview/previewReference";
import { PreviewNotice } from "../preview/PreviewNotice";
import { SCREENS, type ScreenSpec } from "./screens";

/**
 * The screen's state: the values, errors and last result.
 *
 * A request is never retried automatically, and a second submit is ignored
 * while one is running.
 *
 * Live (the default data mode, src/api/dataMode.ts) the submission goes to
 * POST /api/v1/transactions through the signed-in session's client; in preview
 * mode it goes to the stand-in service and the ?mock= failures apply.
 */
function useNewTransactionState(live: boolean) {
  const { api } = useAuth();
  const [params] = useSearchParams();
  const failure = live ? null : readMockFailure(params);

  const [values, setValues] = useState<FormValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<FormErrorView | null>(null);
  const [status, setStatus] = useState<"idle" | "submitting" | "done">("idle");
  const [result, setResult] = useState<LiveSubmitResult | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);
  const inFlight = useRef(false);

  function handleChange(next: FormValues) {
    setErrors((current) => withoutChangedErrors(current, values, next));
    setValues(next);
  }

  async function handleSubmit(reference: ReferenceData) {
    if (inFlight.current) return;
    const checked = validateForm(values, reference);
    if (!checked.payload) {
      setErrors(checked.errors);
      setFormError(null);
      setFocusSignal((n) => n + 1);
      return;
    }

    inFlight.current = true;
    setErrors({});
    setFormError(null);
    setResult(null);
    setStatus("submitting");
    try {
      const outcome: LiveSubmitResult = live
        ? await submitTransaction(api, checked.payload)
        : await submitPreviewTransaction(checked.payload, { failure });
      setResult(outcome);
      if (outcome.kind === "error") {
        const described = describeFailure(outcome.error);
        setErrors(described.fields);
        setFormError(described.form);
        if (Object.keys(described.fields).length > 0) setFocusSignal((n) => n + 1);
      } else if (outcome.kind === "uncertain") {
        // No way to tell whether it was saved: warn, keep what was typed, and retry nothing.
        setFormError(describeUncertain(outcome.reason));
      }
    } catch {
      if (live) {
        // Not reachable in practice (submitTransaction never throws), but if it ever happens
        // the transaction may have been sent, so it is never reported as "nothing was saved".
        setResult({ kind: "uncertain", reason: "unreadable" });
        setFormError(describeUncertain("unreadable"));
      } else {
        setFormError({
          title: "Something went wrong",
          messages: ["The preview submission failed unexpectedly. Nothing was saved."],
          code: "PREVIEW_ERROR",
          requestId: "preview",
        });
      }
    } finally {
      inFlight.current = false;
      setStatus("done");
    }
  }

  function handleReset() {
    setValues(initialValues());
    setErrors({});
    setFormError(null);
    setResult(null);
    setStatus("idle");
  }

  return { failure, values, errors, formError, status, result, focusSignal, handleChange, handleSubmit, handleReset };
}

/**
 * The corridor of the last routed transaction, or null when there is no routed result. It is the
 * only thing the result contributes to the globe: it enables the replay of that corridor's arc,
 * and no amount, allocation, venue or timing crosses over.
 */
function routedCorridor(result: LiveSubmitResult | null): string | null {
  return result?.kind === "routed" ? result.transaction.corridor : null;
}

/**
 * New transaction. Live by default: the form's options come
 * from three separate reads (corridors from GET /api/v1/network, scenarios from
 * GET /api/v1/scenarios, policies from GET /api/v1/meta), each with its own
 * loading and error and its own retry, and the submission goes to
 * POST /api/v1/transactions. In preview mode (VITE_API_MODE=preview) the options
 * and the stand-in submission service are the preview data, nothing is sent to
 * the API, and the failures ?mock=validation|busy|timeout|unavailable|notready|error apply.
 */
function NewTransaction({
  spec,
  state,
  live,
}: {
  spec: ScreenSpec;
  state: ReturnType<typeof useNewTransactionState>;
  live: boolean;
}) {
  const { failure, values, errors, formError, status, result, focusSignal } = state;
  const liveReference = useLiveReference(live);
  const reference: ReferenceData | null = live ? liveReference.reference : PREVIEW_REFERENCE;

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow={spec.eyebrow}
        title={spec.title}
        description={spec.description}
        actions={<StatusIndicator tone="neutral" label={live ? "Live data" : "Not connected"} />}
        meta={<MandatoryLabel kind="simulated" />}
      />

      {/* One quiet group, so three stacked notices don't compete with the form. */}
      {live && !spec.showCarryOverNote && !failure ? null : (
        <div className="space-y-3">
          {live ? null : <PreviewNotice />}
          {spec.showCarryOverNote ? <Notice>{NO_LIQUIDITY_CARRY_OVER}</Notice> : null}
          {failure ? (
            <Notice title={`Preview failure mode: ${failure}`}>
              Every submission returns this failure, so you can review how it looks. Remove{" "}
              <code className="text-ink-body">?mock=</code> from the address to leave this mode.
            </Notice>
          ) : null}
        </div>
      )}

      {/*
       * From 1280px the globe holds the left column and the transfer controls sit beside it,
       * which is the pairing the screen is about: pick a corridor, watch the globe turn to it.
       * The globe is sticky there, so it stays framed while a long form is filled in.
       *
       * Below 1280px the two columns become one and the DOM order takes over: the form first,
       * then the globe, then the journey. The form is the task; the globe illustrates it. The
       * order utilities only apply at the width where there are two columns to order.
       */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(28rem,34rem)]">
        <div className="space-y-6 xl:order-2">
          {reference ? (
            <TransactionForm
              values={values}
              errors={errors}
              reference={reference}
              submitting={status === "submitting"}
              formError={formError}
              focusSignal={focusSignal}
              onChange={state.handleChange}
              onSubmit={() => state.handleSubmit(reference)}
              onReset={state.handleReset}
            />
          ) : (
            <ReferenceStatus queries={liveReference.queries} />
          )}

          <JourneyTracker status={status} result={result} />
        </div>

        <div className="xl:sticky xl:top-6 xl:order-1">
          <CorridorGlobePanel selectedCorridor={values.corridor} resultCorridor={routedCorridor(result)} />
        </div>
      </div>

      {/* The result takes the whole width, so nothing is left beside it once one arrives. */}
      <div aria-live="polite">
        <ResultPanel status={status} result={result} live={live} />
      </div>
    </div>
  );
}

/**
 * New transaction, at every width: the real screen is no longer gated behind
 * 1024px and the layout stacks instead. The other placeholder screens keep
 * their own gates.
 */
export function NewTransactionPage() {
  const live = useDataMode() === "live";
  const state = useNewTransactionState(live);
  const spec = SCREENS.find((s) => s.path === "/transactions/new");
  if (!spec) throw new Error("The /transactions/new screen spec is missing from SCREENS.");

  return <NewTransaction spec={spec} state={state} live={live} />;
}
