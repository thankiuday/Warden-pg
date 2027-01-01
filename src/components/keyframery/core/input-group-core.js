import { definePrimitive } from "@ui-sdk/core";
const CONTROL = "input, textarea";
function controlOf(root) {
  return root?.querySelector(CONTROL) ?? null;
}
function read(control) {
  if (!control) return {};
  return {
    filled: control.value.length > 0,
    length: control.value.length,
    max: control.maxLength > 0 ? control.maxLength : 0,
    invalid: control.getAttribute("aria-invalid") === "true",
    disabled: control.disabled,
    multiline: control instanceof HTMLTextAreaElement
  };
}
function same(a, b) {
  return Object.keys(a).every((key) => a[key] === b[key]);
}
const inputGroup = definePrimitive({
  name: "input-group",
  state: () => ({
    focused: false,
    focusVisible: false,
    filled: false,
    length: 0,
    max: 0,
    invalid: false,
    disabled: false,
    multiline: false
  }),
  controlled: ["invalid", "disabled", "multiline", "max"],
  api: (context) => {
    const { store } = context;
    const update = (next) => {
      if (!same(next, store.get())) store.set(next);
    };
    return {
      /** Reads the control again: its text, length, limit and whether it is invalid or disabled. */
      refresh(root) {
        update(read(controlOf(root)));
      },
      focusIn(event, root) {
        const target = event.target;
        const inControl = target.matches(CONTROL);
        update({ ...read(controlOf(root)), focused: inControl, focusVisible: inControl && target.matches(":focus-visible") });
      },
      focusOut(event, root) {
        const next = event.relatedTarget;
        const stillIn = !!next && root.contains(next) && next.matches(CONTROL);
        update({ ...read(controlOf(root)), focused: stillIn, focusVisible: stillIn && store.get().focusVisible });
      },
      /** Moves focus into the control, as a press on an addon's text or icon does. */
      focusControl(from) {
        const control = controlOf(from.closest('[data-slot="input-group"]'));
        if (control && !control.disabled) control.focus();
      }
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      state: (state) => state,
      attrs: (state) => ({
        "data-focused": state.focused ? "" : void 0,
        "data-focus-visible": state.focusVisible ? "" : void 0,
        "data-filled": state.filled ? "" : void 0,
        "data-invalid": state.invalid ? "" : void 0,
        "data-disabled": state.disabled ? "" : void 0,
        "data-multiline": state.multiline ? "" : void 0
      }),
      on: {
        focusin: (event, { el, api }) => el && api.focusIn(event, el),
        focusout: (event, { el, api }) => el && api.focusOut(event, el),
        input: (_event, { el, api }) => el && api.refresh(el),
        change: (_event, { el, api }) => el && api.refresh(el)
      },
      bind: (el, part) => {
        part.api.refresh(el);
        const observer = new MutationObserver(() => part.api.refresh(el));
        observer.observe(el, { subtree: true, attributes: true, attributeFilter: ["aria-invalid", "disabled", "maxlength"] });
        return () => observer.disconnect();
      }
    }),
    /* Icons, text, buttons or a count beside or around the control. */
    addon: slot({
      role: "group",
      props: { align: "string" },
      state: (state, part) => ({ align: part.props.align ?? "inline-start", focused: state.focused, filled: state.filled }),
      attrs: (_state, part) => ({ "data-align": part.props.align ?? "inline-start" }),
      on: {
        /* Text and icons in an addon focus the control, like a label. Buttons and links keep their own press. */
        click: (event, { el, api }) => {
          const target = event.target;
          if (!el || target.closest("button, a, input, textarea, select, [role=button]")) return;
          api.focusControl(el);
        }
      }
    }),
    /* Plain words in an addon: a unit, a prefix like "https://", a hint. */
    text: slot({}),
    /* How many characters the control holds, or how many are left under its `maxLength`. */
    count: slot({
      props: { show: "string" },
      state: (state, part) => {
        const left = state.max ? state.max - state.length : 0;
        return {
          value: part.props.show === "left" && state.max ? left : state.length,
          length: state.length,
          max: state.max,
          near: state.max > 0 && left <= Math.max(1, Math.round(state.max * 0.1))
        };
      },
      attrs: (state) => {
        const left = state.max ? state.max - state.length : 0;
        return {
          "data-near-limit": state.max > 0 && left <= Math.max(1, Math.round(state.max * 0.1)) ? "" : void 0,
          "data-at-limit": state.max > 0 && left <= 0 ? "" : void 0
        };
      }
    })
  }),
  /* Expose validation and control metadata; the Input or Textarea owns its value and actions. */
  agent: { actions: [] }
});
export {
  inputGroup
};
