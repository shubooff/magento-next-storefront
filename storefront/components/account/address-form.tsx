"use client";

import { CircleAlertIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { Controller, useWatch } from "react-hook-form";

import { signInAgain } from "@/components/account/account-actions";
import { Notice, useFailureMessage } from "@/components/account/form-parts";
import { CheckboxField, TextField, useAccountForm } from "@/components/account/rhf-fields";
import { useTranslator } from "@/components/shell/locale-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Link } from "@/components/ui/link";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { createAddress, updateAddress } from "@/lib/customer/action";
import {
  ADDRESS_LINE_LENGTH,
  POSTCODE_LENGTH,
  TELEPHONE,
  TELEPHONE_LENGTH,
} from "@/lib/customer/limits";
import type { AccountAddress } from "@/lib/customer/types";
import type { ClientMessageKey } from "@/lib/i18n/translate";
import type { AddressCountry } from "@/lib/store/types";

// The address book's form (spec 05 section 5): provisional until P6-5 builds the checkout's
// address form (spec 06 section 3), which replaces it here. The country's regions come from
// Magento's directory: a list where Magento has one, else a text field. React Hook Form, as every
// form with two or more fields (D-121); `createAddress` or `updateAddress` decides.

type Values = {
  firstName: string;
  lastName: string;
  company: string;
  countryCode: string;
  street: string;
  /** Lines 2 and up, as many as Magento takes (and any more an address already has). */
  streetMore: string[];
  postcode: string;
  city: string;
  regionId: string;
  region: string;
  telephone: string;
  defaultShipping: boolean;
  defaultBilling: boolean;
};

const MESSAGES: Readonly<Record<string, ClientMessageKey>> = {
  firstName: "account.firstNameRequired",
  lastName: "account.lastNameRequired",
  company: "account.invalid",
  countryCode: "account.countryRequired",
  street: "account.streetRequired",
  postcode: "account.invalid",
  city: "account.cityRequired",
  regionId: "account.regionRequired",
  region: "account.invalid",
  telephone: "account.telephoneInvalid",
};

function initial(address: AccountAddress | null, country: string, streetLines: number): Values {
  const more = Math.max(streetLines, address?.street.length ?? 0, 1) - 1;
  return {
    firstName: address?.firstName ?? "",
    lastName: address?.lastName ?? "",
    company: address?.company ?? "",
    countryCode: address?.countryCode || country,
    street: address?.street[0] ?? "",
    streetMore: Array.from({ length: more }, (_, index) => address?.street[index + 1] ?? ""),
    postcode: address?.postcode ?? "",
    city: address?.city ?? "",
    regionId: address?.region?.id ? String(address.region.id) : "",
    region: address?.region?.id ? "" : (address?.region?.name ?? ""),
    telephone: address?.telephone ?? "",
    defaultShipping: address?.defaultShipping ?? false,
    defaultBilling: address?.defaultBilling ?? false,
  };
}

export function AddressForm({
  address,
  countries,
  country,
  streetLines,
  waiting = false,
}: {
  address: AccountAddress | null;
  countries: readonly AddressCountry[];
  /** The country a new address starts with. */
  country: string;
  /** How many street lines Magento takes (`customer/address/street_lines`). */
  streetLines: number;
  /** The hole's placeholder: the form itself, empty and inert, while the address is read. */
  waiting?: boolean;
}) {
  const t = useTranslator();
  const router = useRouter();
  const failureMessage = useFailureMessage();
  const id = useId();
  const { form, rules, pending, formError, action, refuseFields, refuse } = useAccountForm<Values>(
    initial(address, country, streetLines),
    MESSAGES,
  );
  const countryCode = useWatch({ control: form.control, name: "countryCode" });
  const regions = countries.find((entry) => entry.code === countryCode)?.regions ?? [];
  const line = (field: string, required: boolean) => ({
    validate: (value: string) => {
      const trimmed = value.trim();
      if (trimmed.length > ADDRESS_LINE_LENGTH.max) {
        return t("account.tooLong", { max: ADDRESS_LINE_LENGTH.max });
      }
      return !required || trimmed.length > 0 || rules.message(field);
    },
  });
  const submit = action(async (values) => {
    const regionId = regions.length > 0 && values.regionId ? Number(values.regionId) : null;
    const input = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      company: values.company.trim(),
      countryCode: values.countryCode,
      street: values.street.trim(),
      streetMore: values.streetMore.map((line) => line.trim()),
      postcode: values.postcode.trim(),
      city: values.city.trim(),
      regionId,
      // The text field is the region only for a country without Magento's list.
      region: regions.length === 0 ? values.region.trim() : "",
      telephone: values.telephone.trim(),
      defaultShipping: values.defaultShipping,
      defaultBilling: values.defaultBilling,
    };
    let result;
    try {
      result = address
        ? await updateAddress({ uid: address.uid, address: input })
        : await createAddress({ address: input });
    } catch {
      result = { ok: false, reason: "unavailable" } as const;
    }
    if (result.ok) {
      // Next.js keeps this page mounted for a later visit: a new address starts empty again.
      form.reset(initial(address, country, streetLines));
      router.push("/account/addresses");
      router.refresh();
      return;
    }
    if (result.reason === "expired") return signInAgain();
    if (result.reason === "invalid") refuseFields(result.fields);
    refuse(
      result.reason === "refused"
        ? result.message
        : result.reason === "credentials"
          ? failureMessage("unavailable")
          : failureMessage(result.reason),
    );
  });
  const error = formError?.message;
  return (
    <form
      data-slot="address-form"
      aria-busy={waiting || undefined}
      inert={waiting}
      className="flex flex-col gap-6"
      action={submit}
      noValidate
    >
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid max-w-190 grid-cols-1 gap-4 md:grid-cols-2">
        <TextField
          control={form.control}
          name="firstName"
          rules={rules.firstName}
          autoComplete="given-name"
          required
          label={t("account.firstName")}
        />
        <TextField
          control={form.control}
          name="lastName"
          rules={rules.lastName}
          autoComplete="family-name"
          required
          label={t("account.lastName")}
        />
        <TextField
          control={form.control}
          name="company"
          rules={line("company", false)}
          autoComplete="organization"
          className="md:col-span-2"
          label={t("account.company")}
        />
        <Controller
          control={form.control}
          name="countryCode"
          rules={{
            validate: (value: string) => value.length === 2 || rules.message("countryCode"),
          }}
          render={({ field, fieldState }) => (
            <Field
              data-invalid={fieldState.error ? true : undefined}
              className="max-w-90 md:col-span-2"
            >
              <FieldLabel htmlFor={`${id}-country`}>{t("account.country")}</FieldLabel>
              <NativeSelect
                {...field}
                id={`${id}-country`}
                autoComplete="country"
                aria-invalid={fieldState.error ? true : undefined}
                onChange={(event) => {
                  field.onChange(event.target.value);
                  form.setValue("regionId", "");
                  form.setValue("region", "");
                }}
              >
                {countries.map((entry) => (
                  <NativeSelectOption key={entry.code} value={entry.code}>
                    {entry.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {fieldState.error && (
                <FieldError>
                  <CircleAlertIcon aria-hidden="true" />
                  <span>{fieldState.error.message}</span>
                </FieldError>
              )}
            </Field>
          )}
        />
        <TextField
          control={form.control}
          name="street"
          rules={line("street", true)}
          autoComplete="address-line1"
          required
          className="md:col-span-2"
          label={t("account.street")}
        />
        {form.getValues("streetMore").map((_, index) => (
          <TextField
            key={index}
            control={form.control}
            name={`streetMore.${index}`}
            rules={line("streetMore", false)}
            autoComplete={index === 0 ? "address-line2" : index === 1 ? "address-line3" : "off"}
            className="md:col-span-2"
            label={t("account.streetLine", { line: index + 2 })}
          />
        ))}
        <TextField
          control={form.control}
          name="postcode"
          rules={{
            validate: (value: string) =>
              value.trim().length <= POSTCODE_LENGTH.max ||
              t("account.tooLong", { max: POSTCODE_LENGTH.max }),
          }}
          autoComplete="postal-code"
          label={t("account.postcode")}
        />
        <TextField
          control={form.control}
          name="city"
          rules={line("city", true)}
          autoComplete="address-level2"
          required
          label={t("account.city")}
        />
        {regions.length > 0 ? (
          <Controller
            control={form.control}
            name="regionId"
            render={({ field, fieldState }) => (
              <Field
                data-invalid={fieldState.error ? true : undefined}
                className="max-w-90 md:col-span-2"
              >
                <FieldLabel htmlFor={`${id}-region`}>{t("account.region")}</FieldLabel>
                <NativeSelect
                  {...field}
                  id={`${id}-region`}
                  autoComplete="address-level1"
                  aria-invalid={fieldState.error ? true : undefined}
                >
                  <NativeSelectOption value="">{t("account.regionChoose")}</NativeSelectOption>
                  {regions.map((region) => (
                    <NativeSelectOption key={region.id} value={String(region.id)}>
                      {region.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {fieldState.error && (
                  <FieldError>
                    <CircleAlertIcon aria-hidden="true" />
                    <span>{fieldState.error.message}</span>
                  </FieldError>
                )}
              </Field>
            )}
          />
        ) : (
          <TextField
            control={form.control}
            name="region"
            rules={line("region", false)}
            autoComplete="address-level1"
            className="md:col-span-2"
            label={t("account.region")}
          />
        )}
        <TextField
          control={form.control}
          name="telephone"
          rules={{
            validate: (value: string) => {
              const trimmed = value.trim();
              if (trimmed.length > TELEPHONE_LENGTH.max) {
                return t("account.tooLong", { max: TELEPHONE_LENGTH.max });
              }
              return (
                (trimmed.length >= TELEPHONE_LENGTH.min && TELEPHONE.test(trimmed)) ||
                rules.message("telephone")
              );
            },
          }}
          type="tel"
          autoComplete="tel"
          required
          className="md:col-span-2"
          label={t("account.telephone")}
        />
        <div className="flex flex-col gap-2 md:col-span-2">
          <CheckboxField
            control={form.control}
            name="defaultShipping"
            label={t("account.defaultShippingCheck")}
          />
          <CheckboxField
            control={form.control}
            name="defaultBilling"
            label={t("account.defaultBillingCheck")}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className={buttonVariants({ variant: "secondary" })}
        >
          {t("account.saveAddress")}
        </button>
        <Link
          href="/account/addresses"
          prefetch="hover"
          className={buttonVariants({ variant: "ghost" })}
        >
          {t("account.cancel")}
        </Link>
      </div>
    </form>
  );
}
