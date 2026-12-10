import { useState } from "react";
import Button from "../../components/ui/Button";
import Icon from "../../components/ui/Icon";
import Modal from "../../components/ui/Modal";
import { issueFaceEnrollment, lookupFaceStudent } from "../../lib/apiClient";

const identifiers = [
  { value: "student_id_number", label: "Student number" },
  { value: "email", label: "Student email" },
  { value: "national_id", label: "National ID" },
];

const studentFields = [
  { name: "name_en", label: "Full name (English)", minLength: 2, maxLength: 200 },
  { name: "name_ar", label: "Full name (Arabic)", minLength: 2, maxLength: 200 },
  { name: "student_id_number", label: "Student number", maxLength: 50 },
  { name: "email", label: "Student email", type: "email", maxLength: 254 },
  { name: "national_id", label: "National ID", minLength: 10, maxLength: 20 },
  { name: "faculty", label: "Faculty", minLength: 2, maxLength: 100 },
  { name: "major", label: "Major", minLength: 2, maxLength: 100 },
];

function StudentSummary({ student }) {
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-[var(--role-primary-surface)] px-4 py-3">
      <Icon name="person" className="text-[var(--role-primary)]" />
      <div>
        <p className="font-semibold" dir="auto">{student.name}</p>
        <p className="text-sm text-[var(--color-text-secondary)]">
          {[student.student_id_number, student.level && `Level ${student.level}`].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}

export default function FaceEnrollmentDialog({ onClose, onStudentCreated }) {
  const [field, setField] = useState("student_id_number");
  const [value, setValue] = useState("");
  const [step, setStep] = useState("lookup");
  const [existing, setExisting] = useState(null);
  const [details, setDetails] = useState({});
  const [grant, setGrant] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function findStudent(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const student = await lookupFaceStudent(field, value);
      setExisting(student);
      setDetails({ [field]: value.trim(), level: "" });
      setStep(student ? "existing" : "new");
    } catch (lookupError) {
      setError(lookupError.message);
    } finally {
      setLoading(false);
    }
  }

  async function createCode(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await issueFaceEnrollment(existing ? { student_id: existing.id } : { student: details });
      setGrant(result);
      setStep("capture");
      if (!existing) onStudentCreated();
    } catch (issueError) {
      setError(issueError.message);
    } finally {
      setLoading(false);
    }
  }

  function backToLookup() {
    setError("");
    setStep("lookup");
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(grant.code);
      setCopied(true);
    } catch {
      setError("Select and copy the enrollment code manually.");
    }
  }

  return (
    <Modal open title="Register a face" size="md" onClose={() => { if (!loading) onClose(); }}>
      {step === "lookup" && (
        <form className="campus-form" onSubmit={findStudent}>
          <p className="text-sm text-[var(--color-text-secondary)]">Check the student register before opening the camera.</p>
          <div className="grid gap-3 sm:grid-cols-[0.9fr_1.3fr]">
            <label className="campus-field">
              Search by
              <select value={field} onChange={(event) => { setField(event.target.value); setValue(""); }}>
                {identifiers.map(({ value: key, label }) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="campus-field">
              {identifiers.find((option) => option.value === field).label}
              <input autoFocus required maxLength={254} value={value} onChange={(event) => setValue(event.target.value)} />
            </label>
          </div>
          <div className="flex justify-end"><Button type="submit" loading={loading}>Find student</Button></div>
        </form>
      )}

      {(step === "existing" || step === "new") && (
        <form className="campus-form" onSubmit={createCode}>
          {existing ? (
            <>
              <p className="text-sm text-[var(--color-text-secondary)]">Existing student found. Confirm this is the person at the camera.</p>
              <StudentSummary student={existing} />
            </>
          ) : (
            <>
              <p className="text-sm text-[var(--color-text-secondary)]">No student matched that identifier. Enter the new student’s details to create their record.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {studentFields.map(({ name, label, type, minLength, maxLength }) => (
                  <label key={name} className="campus-field">
                    {label}
                    <input autoFocus={name === "name_en"} required type={type} minLength={minLength} maxLength={maxLength}
                      dir={name === "name_ar" ? "rtl" : undefined} value={details[name] || ""}
                      onChange={(event) => setDetails({ ...details, [name]: event.target.value })} />
                  </label>
                ))}
                <label className="campus-field">
                  Level
                  <select required value={details.level} onChange={(event) => setDetails({ ...details, level: event.target.value })}>
                    <option value="">Select a level</option>
                    {[1, 2, 3, 4].map((level) => <option key={level} value={level}>Level {level}</option>)}
                  </select>
                </label>
              </div>
            </>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="secondary" disabled={loading} onClick={backToLookup}>Back to search</Button>
            <Button type="submit" loading={loading}>{existing ? "Get camera code" : "Create student and get code"}</Button>
          </div>
        </form>
      )}

      {step === "capture" && (
        <div className="campus-form">
          <StudentSummary student={grant.student} />
          <p className="text-sm text-[var(--color-text-secondary)]">
            Copy this one-time code, open the camera app on this PC, and choose Paste code. The code expires in 10 minutes.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="campus-field min-w-0 flex-1">
              Camera enrollment code
              <input className="font-mono" type="text" readOnly value={grant.code} onFocus={(event) => event.target.select()} />
            </label>
            <Button variant="secondary" onClick={copyCode}>{copied ? "Copied" : "Copy code"}</Button>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <a href="attendance-camera://register"
              className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--role-primary)] px-4 font-semibold text-white hover:bg-[var(--role-primary-strong)]">
              <Icon name="open_in_new" /> Open camera app
            </a>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">{error}</p>}
    </Modal>
  );
}
