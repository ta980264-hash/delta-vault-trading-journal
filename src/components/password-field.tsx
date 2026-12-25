import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";
import { useLanguage } from "@/lib/i18n";

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  id: string;
};

export function PasswordField({ id, ...inputProps }: PasswordFieldProps) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field">
      <input {...inputProps} id={id} type={visible ? "text" : "password"} />
      <button
        type="button"
        className="password-toggle"
        aria-label={
          visible ? t("Hide password", "စကားဝှက် ဖျောက်ရန်") : t("Show password", "စကားဝှက် ပြရန်")
        }
        aria-pressed={visible}
        aria-controls={id}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>
    </div>
  );
}
