// How the model words what it says: through the translator the panel hands in
// (api.i18n.t, keyed by the English), or, without one, in English as Safelight
// words it: the key with its placeholders filled, a count picking the plural
// form in locales/en.json.

import en from "../../locales/en.json" with { type: "json" };

export type Values = Readonly<Record<string, string | number>>;
export type Translate = (key: string, values?: Values) => string;

const plurals: Readonly<Record<string, Readonly<{ one: string; other: string }>>> = en;

export const english: Translate = (key, values) => {
  const forms = plurals[key];
  const text = forms ? (values?.count === 1 ? forms.one : forms.other) : key;
  return text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));
};
