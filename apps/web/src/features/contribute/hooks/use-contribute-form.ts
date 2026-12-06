import { useReducer } from "react";

import { useSubmitCard } from "@/features/contribute/hooks/use-card-submission";
import {
  contributeFormInitialState,
  contributeFormReducer,
  printingErrorIndexes,
} from "@/features/contribute/lib/contribute-form-state";
import type {
  ContributeFormCard,
  ContributeFormPrinting,
  ContributeFormState,
} from "@/features/contribute/lib/contribute-json";
import {
  buildSubmissionPayload,
  validateContribution,
} from "@/features/contribute/lib/contribute-json";

interface UseContributeFormOptions {
  initial: ContributeFormState;
  lockedSlug?: string;
}

export function useContributeForm({ initial, lockedSlug }: UseContributeFormOptions) {
  const [state, dispatch] = useReducer(
    contributeFormReducer,
    contributeFormInitialState(initial, Boolean(lockedSlug)),
  );
  const submit = useSubmitCard();

  function clearSuccess() {
    if (submit.isSuccess) {
      submit.reset();
    }
  }

  function setCardField<K extends keyof ContributeFormCard>(key: K, value: ContributeFormCard[K]) {
    clearSuccess();
    dispatch({ type: "setCardField", key, value });
  }

  function setPrintingField<K extends keyof ContributeFormPrinting>(
    index: number,
    key: K,
    value: ContributeFormPrinting[K],
  ) {
    clearSuccess();
    dispatch({ type: "setPrintingField", index, key, value });
  }

  function addPrinting() {
    dispatch({ type: "addPrinting" });
  }

  function duplicatePrinting(index: number) {
    dispatch({ type: "duplicatePrinting", index });
  }

  function removePrinting(index: number) {
    dispatch({ type: "removePrinting", index });
  }

  function setActivePrinting(index: number | null) {
    dispatch({ type: "setActivePrinting", index });
  }

  function setNote(note: string) {
    clearSuccess();
    dispatch({ type: "setNote", note });
  }

  function prefillFromExisting(prefilled: ContributeFormState) {
    clearSuccess();
    dispatch({ type: "prefill", state: prefilled });
  }

  function startAnother() {
    submit.reset();
    dispatch({ type: "reset" });
  }

  /** Shows the form's errors and reports whether it may go on. */
  function validate(): boolean {
    const result = validateContribution(state.form);
    dispatch({ type: "submitAttempt", result });
    return result.ok;
  }

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (validate()) {
      submit.mutate(buildSubmissionPayload(state.form, state.note, state.baseline));
    }
  }

  function errorAt(path: string): string | undefined {
    return state.submitted ? state.errors.find((error) => error.path === path)?.message : undefined;
  }

  const isDirty = !submit.isSuccess && (state.form !== state.baseline || state.note !== "");

  return {
    form: state.form,
    isDirty,
    errors: state.errors,
    submitted: state.submitted,
    activePrinting: state.activePrinting,
    note: state.note,
    printingsWithErrors: state.submitted ? printingErrorIndexes(state.errors) : new Set<number>(),
    submit,
    setCardField,
    setPrintingField,
    addPrinting,
    duplicatePrinting,
    removePrinting,
    setActivePrinting,
    setNote,
    prefillFromExisting,
    startAnother,
    validate,
    handleSubmit,
    errorAt,
  };
}

export type ContributeFormApi = ReturnType<typeof useContributeForm>;
