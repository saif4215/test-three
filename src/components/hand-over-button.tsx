"use client";

import { useEffect, useState } from "react";
import { handOverAction, recordDeskPaymentAction } from "@/app/admin/(panel)/pickup/actions";
import { ActionForm, SubmitButton } from "./admin-forms";

/**
 * The big "Hand over" button. It takes two taps (the second says "Yes, hand over") so a stray tap on a phone can't
 * complete an order by accident; an order can't be un-collected.
 */
export function HandOverButton({ id, number, q }: { id: string; number: string; q: string }) {
  const [armed, setArmed] = useState(false);
  // Put the button back to normal if nobody confirms.
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 8000);
    return () => window.clearTimeout(t);
  }, [armed]);

  if (!armed) {
    return (
      <button type="button" onClick={() => setArmed(true)} className="btn-primary w-full !min-h-14 text-lg">
        Hand over<span className="sr-only"> order {number}</span>
      </button>
    );
  }
  return (
    <ActionForm action={handOverAction} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="q" value={q} />
      <div className="flex gap-2">
        <SubmitButton className="btn-primary flex-1 !min-h-14 text-lg" pendingLabel="Handing over…">
          Yes, hand over<span className="sr-only"> order {number}</span>
        </SubmitButton>
        <button type="button" onClick={() => setArmed(false)} className="btn-secondary !min-h-14">Cancel</button>
      </div>
    </ActionForm>
  );
}

/** For an order nobody has paid for online: record that the money was taken at the desk. */
export function RecordPaymentButton({ id, amount, q }: { id: string; amount: string; q: string }) {
  return (
    <ActionForm action={recordDeskPaymentAction} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="q" value={q} />
      <SubmitButton className="btn-secondary w-full !min-h-12" pendingLabel="Recording…">
        Record {amount} received
      </SubmitButton>
    </ActionForm>
  );
}
