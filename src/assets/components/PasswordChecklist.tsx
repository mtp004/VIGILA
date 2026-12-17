import 'bootstrap-icons/font/bootstrap-icons.css';
import { PASSWORD_RULES } from '../auth/passwordRules';

// Each rule shows red until the password meets it, then green
const PasswordChecklist = ({ password }: { password: string }) => (
  <ul className="list-unstyled form-text mb-0 mt-1">
    {PASSWORD_RULES.map((rule) => {
      const met = rule.test(password);
      return (
        <li key={rule.label} className={met ? 'text-success' : 'text-danger'}>
          <i className={`bi ${met ? 'bi-check-circle-fill' : 'bi-x-circle'} me-1`} />
          {rule.label}
        </li>
      );
    })}
  </ul>
);

export default PasswordChecklist;
