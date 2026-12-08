"use client";

import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import { useId, useState } from "react";
import { Controller } from "react-hook-form";

import { Notice, useFailureMessage, useProtectedAction } from "@/components/account/form-parts";
import { TextField } from "@/components/account/rhf-fields";
import { contactRules } from "@/components/contact/rules";
import { useServerForm } from "@/components/forms/server-form";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { sendContactMessage } from "@/lib/contact/action";

// The contact form (the Contact board; spec 05 section 7, D-138): name, address, an optional phone
// and the message, sent to the Server Action through the bot check's client half (spec 05 section
// 3). Sent, the form is emptied and says so under its button, where it stays for another message.
// React Hook Form, as every shop form with two or more fields (D-121).

type Values = { name: string; email: string; telephone: string; message: string };

const EMPTY: Values = { name: "", email: "", telephone: "", message: "" };

export function ContactForm() {
  const t = useTranslator();
  const { rules, fieldMessage } = contactRules(t, useLocale());
  const failureMessage = useFailureMessage();
  const protectedAction = useProtectedAction();
  const id = useId();
  const [sent, setSent] = useState(false);
  const { form, pending, formError, action, refuseFields, refuse } = useServerForm<Values>({
    defaultValues: EMPTY,
    message: fieldMessage,
  });
  const submit = action(async (values) => {
    setSent(false);
    const result = await protectedAction.send(() =>
      sendContactMessage({
        name: values.name.trim(),
        email: values.email.trim(),
        telephone: values.telephone.trim(),
        message: values.message.trim(),
      }),
    );
    if (result.ok) {
      form.reset(EMPTY);
      setSent(true);
      return;
    }
    if (result.reason === "invalid") refuseFields(result.fields);
    refuse(result.reason === "refused" ? result.message : failureMessage(result.reason));
  });
  const error = formError?.message;
  const start = protectedAction.start;
  return (
    <form data-slot="contact-form" className="flex flex-col gap-4" action={submit} noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          control={form.control}
          onFocus={start}
          name="name"
          rules={rules.name}
          autoComplete="name"
          required
          label={t("contact.name")}
        />
        <TextField
          control={form.control}
          onFocus={start}
          name="email"
          rules={rules.email}
          type="email"
          autoComplete="email"
          required
          label={t("contact.email")}
        />
        <TextField
          control={form.control}
          onFocus={start}
          name="telephone"
          rules={rules.telephone}
          type="tel"
          autoComplete="tel"
          label={t("contact.telephone")}
          className="md:col-span-2"
        />
        <Controller
          control={form.control}
          name="message"
          rules={rules.message}
          render={({ field, fieldState }) => {
            const fieldId = `${id}-message`;
            const refusal = fieldState.error?.message;
            return (
              <Field
                data-slot="contact-message"
                data-invalid={refusal ? true : undefined}
                className="md:col-span-2"
              >
                <FieldLabel htmlFor={fieldId}>{t("contact.message")}</FieldLabel>
                <Textarea
                  {...field}
                  id={fieldId}
                  rows={6}
                  required
                  onFocus={start}
                  aria-invalid={refusal ? true : undefined}
                  aria-describedby={refusal ? `${fieldId}-error` : undefined}
                />
                {refusal && (
                  <FieldError id={`${fieldId}-error`}>
                    <CircleAlertIcon aria-hidden="true" />
                    <span>{refusal}</span>
                  </FieldError>
                )}
              </Field>
            );
          }}
        />
      </div>
      <div>
        <button
          type="submit"
          disabled={pending}
          className={buttonVariants({ variant: "secondary", size: "lg" })}
        >
          {t("contact.send")}
        </button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div role="status" data-slot="contact-sent" className="flex items-center gap-2 text-success">
        {sent && (
          <>
            <CircleCheckIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 wrap-label">{t("contact.sent")}</span>
          </>
        )}
      </div>
    </form>
  );
}
