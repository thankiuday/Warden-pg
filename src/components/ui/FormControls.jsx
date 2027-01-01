"use client";

import { Children, isValidElement, useEffect, useId, useMemo, useRef, useState } from "react";
import { Checkbox, CheckboxIndicator } from "@/components/keyframery/checkbox";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/keyframery/combobox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/keyframery/field";
import {
  FileInput,
  FileInputDropzone,
  FileInputDropzoneIcon,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInputTrigger,
  formatFileSize,
} from "@/components/keyframery/file-input";
import { Input, InputClear, InputGroup } from "@/components/keyframery/input";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@/components/keyframery/number-input";
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSeparator,
  OTPInputSlot,
} from "@/components/keyframery/otp-input";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@/components/keyframery/password-input";
import { Radio, RadioGroup, RadioIndicator } from "@/components/keyframery/radio";
import {
  Select,
  SelectArrow,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from "@/components/keyframery/select";
import { Switch } from "@/components/keyframery/switch";
import { Textarea } from "@/components/keyframery/textarea";
import { cn } from "@/lib/utils";
import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  DatePicker,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerTrigger,
} from "@ui-sdk/react/date-picker";
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileText,
} from "lucide-react";

const KF_FIELD_VARS =
  "[--input-height:2.75rem] [--input-radius:12px] [--input-surface:var(--surface)] text-base sm:text-sm";

export function InputField({
  label,
  id,
  name,
  error,
  helper,
  clearable = false,
  className = "",
  onValueChange,
  onChange,
  ...props
}) {
  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      {clearable ? (
        <InputGroup className={cn(KF_FIELD_VARS)}>
          <Input
            id={id}
            className="text-base sm:text-sm"
            onValueChange={(val, details) => {
              onValueChange?.(val, details);
              onChange?.({ target: { value: val, name } });
            }}
            {...props}
          />
          <InputClear aria-label="Clear input" />
        </InputGroup>
      ) : (
        <Input
          id={id}
          className={cn(KF_FIELD_VARS)}
          onValueChange={(val, details) => {
            onValueChange?.(val, details);
            onChange?.({ target: { value: val, name } });
          }}
          {...props}
        />
      )}
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

export function PasswordField({
  label,
  id,
  name,
  value,
  defaultValue,
  onValueChange,
  onChange,
  error,
  helper,
  className = "",
  required,
  disabled,
  readOnly,
  placeholder = "••••",
  maxLength,
  inputMode,
  autoComplete,
  enterKeyHint,
  pattern,
}) {
  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <PasswordInput
        value={value}
        defaultValue={defaultValue}
        name={name}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        onValueChange={(val, details) => {
          onValueChange?.(val, details);
          onChange?.({ target: { value: val, name } });
        }}
        className="[--password-input-height:2.75rem] [--password-input-radius:12px] [--password-input-face:var(--surface)]"
      >
        <PasswordInputControl
          id={id}
          placeholder={placeholder}
          maxLength={maxLength}
          inputMode={inputMode}
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          pattern={pattern}
          className="tabular-nums text-base tracking-widest sm:text-sm"
        />
        <PasswordInputToggle
          aria-label={label ? `Show ${label}` : "Show PIN"}
          className="size-10"
        />
      </PasswordInput>
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

export function NumberField({
  label,
  id,
  name,
  value,
  defaultValue,
  onValueChange,
  onChange,
  min,
  max,
  step = 1,
  error,
  helper,
  required,
  disabled,
  withSteppers = false,
  className = "",
  placeholder,
}) {
  const numericVal =
    value === "" || value === undefined || value === null ? null : Number(value);

  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <NumberInput
        value={Number.isNaN(numericVal) ? null : numericVal}
        defaultValue={defaultValue}
        min={min !== undefined ? Number(min) : undefined}
        max={max !== undefined ? Number(max) : undefined}
        step={Number(step)}
        locale="en-IN"
        required={required}
        disabled={disabled}
        name={name}
        onValueChange={(next) => {
          const strVal = next === null || next === undefined ? "" : String(next);
          onValueChange?.(next);
          onChange?.({ target: { value: strVal, name } });
        }}
        className="[--number-input-height:2.75rem] [--number-input-radius:12px] [--number-input-face:var(--surface)]"
      >
        <NumberInputGroup>
          {withSteppers && <NumberInputDecrement aria-label="Decrease" />}
          <NumberInputControl
            id={id}
            placeholder={placeholder}
            className="tabular-nums text-base sm:text-sm"
          />
          {withSteppers && <NumberInputIncrement aria-label="Increase" />}
        </NumberInputGroup>
      </NumberInput>
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

export function OtpField({
  label,
  id,
  name,
  value,
  onValueChange,
  length = 6,
  error,
  helper,
  required,
  className = "",
}) {
  const slots = Array.from({ length }, (_, idx) => idx);
  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <OTPInput
        id={id}
        maxLength={length}
        value={value}
        onValueChange={onValueChange}
        required={required}
        inputMode="numeric"
        autoComplete="one-time-code"
        className="justify-center"
      >
        <OTPInputGroup>
          {slots.slice(0, Math.ceil(length / 2)).map((idx) => (
            <OTPInputSlot key={idx} index={idx} className="h-12 w-10 text-base font-bold" />
          ))}
        </OTPInputGroup>
        {length >= 6 && (
          <>
            <OTPInputSeparator />
            <OTPInputGroup>
              {slots.slice(Math.ceil(length / 2)).map((idx) => (
                <OTPInputSlot key={idx} index={idx} className="h-12 w-10 text-base font-bold" />
              ))}
            </OTPInputGroup>
          </>
        )}
      </OTPInput>
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

export function TextareaField({
  label,
  id,
  name,
  error,
  helper,
  className = "",
  onValueChange,
  onChange,
  ...props
}) {
  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <Textarea
        id={id}
        className="min-h-[96px] rounded-xl bg-surface text-base sm:text-sm"
        onValueChange={(val) => {
          onValueChange?.(val);
          onChange?.({ target: { value: val, name } });
        }}
        {...props}
      />
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

export function SelectField({
  label,
  id,
  name,
  items: itemsProp,
  children,
  value,
  defaultValue,
  onValueChange,
  onChange,
  placeholder = "Select an option",
  error,
  helper,
  required,
  disabled,
  className = "",
  "aria-label": ariaLabel,
}) {
  const items = useMemo(() => {
    if (Array.isArray(itemsProp) && itemsProp.length > 0) return itemsProp;
    const parsed = [];
    Children.forEach(children, (child) => {
      if (isValidElement(child) && child.type === "option") {
        const val = String(child.props.value ?? "");
        const lbl =
          typeof child.props.children === "string"
            ? child.props.children
            : Array.isArray(child.props.children)
              ? child.props.children.join("")
              : String(child.props.children ?? val);
        if (val !== "") {
          parsed.push({ value: val, label: lbl, disabled: Boolean(child.props.disabled) });
        }
      }
    });
    return parsed;
  }, [itemsProp, children]);

  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <Select
        items={items}
        value={value === "" ? null : value}
        defaultValue={defaultValue}
        name={name}
        required={required}
        disabled={disabled}
        presentation="auto"
        onValueChange={(next) => {
          const v = next ?? "";
          onValueChange?.(v);
          onChange?.({ target: { value: v, name } });
        }}
      >
        <SelectTrigger
          id={id}
          aria-label={ariaLabel}
          className="h-11 w-full rounded-xl bg-surface text-base sm:text-sm"
        >
          <SelectValue placeholder={placeholder} />
          <SelectArrow />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
              <SelectItemText>{item.label}</SelectItemText>
              <SelectItemIndicator />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

export function ComboboxField({
  label,
  id,
  name,
  items = [],
  value,
  onValueChange,
  placeholder = "Search…",
  emptyText = "No matching results",
  error,
  helper,
  required,
  disabled,
  className = "",
  "aria-label": ariaLabel,
}) {
  const normalizedItems = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        searchText: [item.label, ...(Array.isArray(item.keywords) ? item.keywords : [])]
          .filter(Boolean)
          .join(" ")
          .toLowerCase(),
      })),
    [items]
  );

  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <Combobox
        items={normalizedItems}
        value={value === "" ? null : value}
        name={name}
        required={required}
        disabled={disabled}
        presentation="auto"
        itemToString={(item) => item?.label ?? ""}
        filter={(item, query) => {
          const q = String(query || "").trim().toLowerCase();
          if (!q) return true;
          return String(item?.searchText || item?.label || "")
            .toLowerCase()
            .includes(q);
        }}
        onValueChange={(next) => onValueChange?.(next ?? "")}
      >
        <ComboboxTrigger className="h-11 w-full rounded-xl bg-surface">
          <ComboboxInput id={id} placeholder={placeholder} className="text-base sm:text-sm" />
        </ComboboxTrigger>
        <ComboboxContent>
          <ComboboxEmpty>{emptyText}</ComboboxEmpty>
          <ComboboxList>
            {(item) => (
              <ComboboxItem key={item.value} value={item.value} disabled={item.disabled}>
                {item.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

export function DatePickerField({
  label,
  id,
  name,
  value,
  onValueChange,
  minDate,
  maxDate,
  error,
  helper,
  required,
  disabled,
  className = "",
  "aria-label": ariaLabel,
}) {
  const toIsoDate = (input) => {
    if (!input) return "";
    if (typeof input === "string") {
      if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
      const d = new Date(input);
      if (Number.isNaN(d.getTime())) return "";
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
    if (input instanceof Date && !Number.isNaN(input.getTime())) {
      const y = input.getFullYear();
      const m = String(input.getMonth() + 1).padStart(2, "0");
      const day = String(input.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
    return "";
  };

  const isoValue = useMemo(() => toIsoDate(value) || null, [value]);
  const isoMin = useMemo(() => toIsoDate(minDate) || undefined, [minDate]);
  const isoMax = useMemo(() => toIsoDate(maxDate) || undefined, [maxDate]);

  return (
    <Field name={name} invalid={error ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <DatePicker
        value={isoValue}
        locale="en-IN"
        min={isoMin}
        max={isoMax}
        required={required}
        disabled={disabled}
        name={name}
        presentation="auto"
        onValueChange={(nextValue) => onValueChange?.(toIsoDate(nextValue))}
      >
        <div className="flex h-11 w-full items-center gap-2 rounded-xl border border-input bg-surface px-3.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20">
          <DatePickerInput
            id={id}
            className="tabular-nums min-w-0 flex-1 bg-transparent text-base text-foreground focus:outline-none sm:text-sm"
          />
          <DatePickerTrigger
            aria-label="Open calendar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <CalendarIcon className="h-4 w-4" aria-hidden="true" />
          </DatePickerTrigger>
        </div>
        <DatePickerHint className="sr-only" />
        <DatePickerContent
          sideOffset={6}
          className="z-[100] w-72 rounded-2xl border border-border bg-surface p-3 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <CalendarPrevious
              aria-label="Previous month"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground hover:bg-muted"
            >
              <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
            </CalendarPrevious>
            <CalendarHeading className="text-xs font-bold text-foreground" />
            <CalendarNext
              aria-label="Next month"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground hover:bg-muted"
            >
              <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
            </CalendarNext>
          </div>
          <CalendarGrid className="w-full table-fixed border-collapse text-center text-xs">
            <CalendarWeekdays>
              {(index) => (
                <CalendarWeekday
                  index={index}
                  className="py-1 text-[11px] font-semibold text-muted-foreground"
                />
              )}
            </CalendarWeekdays>
            <CalendarWeeks>
              {(cell) => (
                <CalendarDay
                  value={cell.date}
                  className="tabular-nums h-9 w-9 cursor-pointer rounded-lg text-center text-xs font-medium text-foreground transition hover:bg-muted data-[disabled]:cursor-not-allowed data-[disabled]:opacity-35 data-[outside]:text-muted-foreground/40 data-[selected]:bg-primary data-[selected]:font-bold data-[selected]:text-white data-[today]:font-bold data-[today]:text-primary data-[selected]:data-[today]:text-white"
                />
              )}
            </CalendarWeeks>
          </CalendarGrid>
        </DatePickerContent>
      </DatePicker>
      {helper && !error && <FieldDescription>{helper}</FieldDescription>}
      <FieldError>{(state) => error || state.message}</FieldError>
    </Field>
  );
}

const COMPRESSIBLE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function compressImageFile(file, { maxWidth = 1280, quality = 0.82 } = {}) {
  if (
    typeof window === "undefined" ||
    !file ||
    !COMPRESSIBLE_IMAGE_TYPES.has(file.type) ||
    file.size < 120 * 1024 // Skip already-small images
  ) {
    return file;
  }

  let objectUrl = "";
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      objectUrl = URL.createObjectURL(file);
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return file;

    const scale = natW > maxWidth ? maxWidth / natW : 1;
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP; fall back to JPEG if browser lacks WebP canvas encoder
    let outMime = "image/webp";
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, outMime, quality));
    if (!blob || blob.type !== "image/webp") {
      outMime = "image/jpeg";
      blob = await new Promise((resolve) => canvas.toBlob(resolve, outMime, quality));
    }

    if (!blob || blob.size >= file.size) return file;

    const baseName = String(file.name || "upload").replace(/\.[^.]+$/, "");
    const ext = outMime === "image/webp" ? "webp" : "jpg";
    return new File([blob], `${baseName}.${ext}`, {
      type: outMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function FileInputField({
  label,
  id,
  name,
  accept = "image/*",
  onFileChange,
  helper = "Tap to browse, drag & drop, or paste an image",
  className = "",
  compressImage = true,
  maxWidth = 1280,
  quality = 0.82,
  maxRawBytes = 10 * 1024 * 1024,
}) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [selectedMeta, setSelectedMeta] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [sizeError, setSizeError] = useState("");
  const jobIdRef = useRef(0);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFilesChange = async (files) => {
    const raw = files?.[0] || null;
    const myJob = ++jobIdRef.current;

    if (!raw) {
      setSizeError("");
      setSelectedMeta(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      setCompressing(false);
      onFileChange?.(null);
      return;
    }

    if (raw.size > maxRawBytes) {
      setSizeError(`File exceeds ${formatFileSize(maxRawBytes)} limit.`);
      setSelectedMeta(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      onFileChange?.(null);
      return;
    }

    setSizeError("");
    const isImage = raw.type?.startsWith("image/");

    if (isImage) {
      const nextUrl = URL.createObjectURL(raw);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
    } else {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
    }

    let finalFile = raw;
    // Immediately pass the raw file so a quick submit before compression finishes still sends it
    onFileChange?.(raw);
    if (compressImage && COMPRESSIBLE_IMAGE_TYPES.has(raw.type)) {
      setCompressing(true);
      const compressed = await compressImageFile(raw, { maxWidth, quality });
      if (myJob !== jobIdRef.current) return;
      finalFile = compressed;
      setCompressing(false);
    }

    setSelectedMeta({
      name: finalFile.name,
      originalSize: raw.size,
      finalSize: finalFile.size,
      wasCompressed: finalFile.size < raw.size,
      isPdf: raw.type === "application/pdf",
    });
    if (finalFile !== raw) {
      onFileChange?.(finalFile);
    }
  };

  return (
    <Field name={name} invalid={sizeError ? true : undefined} className={cn("min-w-0", className)}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <FileInput
        accept={accept}
        maxFiles={1}
        onValueChange={handleFilesChange}
        className="w-full max-w-none space-y-2"
      >
        <FileInputDropzone className="py-4">
          <FileInputDropzoneIcon />
          <p className="text-xs text-muted-foreground">{helper}</p>
          <FileInputTrigger id={id}>Choose File</FileInputTrigger>
        </FileInputDropzone>
        <FileInputList aria-label="Selected files">
          <FileInputItem className="flex items-center gap-2.5">
            {({ file }) => (
              <>
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt={`Preview of ${file.name}`}
                    className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                  />
                ) : selectedMeta?.isPdf ? (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
                    <FileText className="h-5 w-5" aria-hidden="true" />
                  </div>
                ) : null}
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-foreground">
                    {selectedMeta?.name || file.name}
                  </span>
                  <span className="tabular-nums block text-[11px] text-muted-foreground">
                    {compressing
                      ? "Optimizing image…"
                      : selectedMeta?.wasCompressed
                        ? `${formatFileSize(selectedMeta.originalSize)} → ${formatFileSize(selectedMeta.finalSize)}`
                        : formatFileSize(selectedMeta?.finalSize ?? file.size)}
                  </span>
                </div>
                <FileInputItemRemove aria-label="Remove file" />
              </>
            )}
          </FileInputItem>
        </FileInputList>
      </FileInput>
      {sizeError && <FieldError>{sizeError}</FieldError>}
    </Field>
  );
}

export function SwitchField({ id, label, checked, onCheckedChange, description, className = "" }) {
  const generatedId = useId();
  const switchId = id || generatedId;
  return (
    <Field
      className={cn(
        "flex min-h-[48px] flex-row items-center justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3 shadow-xs transition hover:border-input",
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <FieldLabel
          htmlFor={switchId}
          className="block cursor-pointer text-sm font-semibold text-foreground sm:text-xs"
        >
          {label}
        </FieldLabel>
        {description && (
          <FieldDescription className="text-xs leading-snug text-muted-foreground">
            {description}
          </FieldDescription>
        )}
      </div>
      <Switch
        id={switchId}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="[--switch-height:26px] [--switch-width:46px] [--switch-thumb-size:22px] [--switch-pad:2px]"
      />
    </Field>
  );
}

export function CheckboxField({ label, checked, onCheckedChange, className = "" }) {
  return (
    <label
      className={cn(
        "flex min-h-[40px] cursor-pointer items-center gap-2.5 text-xs font-semibold text-foreground",
        className
      )}
    >
      <Checkbox checked={checked} onCheckedChange={onCheckedChange}>
        <CheckboxIndicator />
      </Checkbox>
      <span>{label}</span>
    </label>
  );
}

export function RadioGroupField({
  label,
  name,
  value,
  onValueChange,
  options = [],
  className = "",
}) {
  return (
    <Field name={name} className={cn("min-w-0", className)}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <RadioGroup
        name={name}
        value={value}
        onValueChange={onValueChange}
        className="grid gap-2 sm:grid-cols-2"
      >
        {options.map((opt) => (
          <label
            key={opt.value}
            className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-foreground transition has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary-soft/50"
          >
            <Radio value={opt.value}>
              <RadioIndicator />
            </Radio>
            <div className="min-w-0">
              <span className="block">{opt.label}</span>
              {opt.description && (
                <span className="block text-[11px] font-normal text-muted-foreground">
                  {opt.description}
                </span>
              )}
            </div>
          </label>
        ))}
      </RadioGroup>
    </Field>
  );
}
