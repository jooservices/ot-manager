import { type ReactNode, useState } from "react";

const KEY = "ot-manager:gate";

/** What the person answered earlier in this tab; the question is asked again in a new tab or window. */
function answered(): "yes" | null {
  try {
    return sessionStorage.getItem(KEY) === "yes" ? "yes" : null;
  } catch {
    return null;
  }
}

/** The question asked when the application is opened: "Có" lets the person in, "Không" keeps the application closed. */
export function Gate({ children }: { children: ReactNode }) {
  const [answer, setAnswer] = useState<"yes" | "no" | null>(answered);
  const yes = () => {
    try {
      sessionStorage.setItem(KEY, "yes");
    } catch {
      // the question is then asked again when the page is reloaded
    }
    setAnswer("yes");
  };
  if (answer === "yes") return <>{children}</>;
  return (
    <div className="overlay gate">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="gateT">
        {answer === "no" ? (
          <>
            <h3 id="gateT">Vậy thì không cho dùng.</h3>
            <p>Tải lại trang nếu đổi ý.</p>
          </>
        ) : (
          <>
            <h3 id="gateT">Mài có yêu tau không</h3>
            <div className="dlgact">
              <button type="button" className="btn" onClick={() => setAnswer("no")}>Không</button>
              <button type="button" className="btn primary" onClick={yes}>Có</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
