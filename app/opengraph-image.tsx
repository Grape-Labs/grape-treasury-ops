import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { siteOrigin } from "@/lib/site-origin";

export const alt =
  "Grape Treasury OPS — treasury tracking, reward reviews, governance proposals and shared progress for Grape DAO.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const logo = await readFile(join(process.cwd(), "public/grape-logo.png"), "base64");
const logoSrc = `data:image/png;base64,${logo}`;

// Public, build-time artwork only. Never fetch or decrypt a shared checkpoint
// for social metadata; the recovery key belongs exclusively in the browser.
export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#101214", color: "#f1f3f0", fontFamily: "sans-serif", padding: "54px 64px", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", right: -80, top: -160, width: 650, height: 700, borderRadius: "50%", background: "radial-gradient(ellipse at center, #b4ef7916 0%, #10121400 70%)", display: "flex" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <img src={logoSrc} alt="" width={54} height={54} />
          <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: -1 }}>Grape Treasury OPS</span>
        </div>
        <span style={{ fontSize: 15, letterSpacing: 2, color: "#a5ada6" }}>BUILT FOR THE DAO</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 66 }}>
        <span style={{ color: "#b4ef79", fontSize: 16, letterSpacing: 3 }}>ONE SHARED WORKSPACE</span>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -3, marginTop: 20 }}>
          <span>Clarity for</span>
          <span>your treasury.</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", color: "#a8b0ad", fontSize: 25, lineHeight: 1.5, marginTop: 24 }}>
          <span>Review rewards. Prepare proposals.</span>
          <span>Pick up where your DAO left off.</span>
        </div>
      </div>

      <div style={{ position: "absolute", display: "flex", top: 188, right: 59, width: 330, height: 302, background: "#b4ef7908", border: "1px solid #b4ef7928", borderRadius: 24, transform: "rotate(5deg)" }} />
      <div style={{ position: "absolute", display: "flex", flexDirection: "column", top: 176, right: 75, width: 330, padding: "26px 26px 22px", background: "#1a1e1c", border: "1px solid #414a3e", borderRadius: 24, boxShadow: "0 20px 50px #00000050" }}>
        <div style={{ display: "flex", fontSize: 23, fontWeight: 700, marginBottom: 20 }}>DAO workspace</div>
        {["Treasury", "Rewards", "Proposals"].map((label, index) => (
          <div key={label} style={{ display: "flex", alignItems: "center", padding: "15px 0", borderTop: "1px solid #30372f", gap: 14 }}>
            <div style={{ display: "flex", width: 28, height: 28, background: "#b4ef7915", color: "#b4ef79", borderRadius: 8, alignItems: "center", justifyContent: "center", fontSize: 15 }}>{index + 1}</div>
            <span style={{ fontSize: 20 }}>{label}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ marginLeft: "auto" }}>
              <path d="M5 12h14M13 6l6 6-6 6" stroke="#b4ef79" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        ))}
        <span style={{ color: "#b4ef79", fontSize: 15, marginTop: 12 }}>Review. Prepare. Share.</span>
      </div>

      <div style={{ position: "absolute", left: 64, right: 64, bottom: 42, borderTop: "1px solid #323830", paddingTop: 24, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ color: "#c2cac2", fontSize: 20 }}>On-chain clarity. Community owned.</span>
        <span style={{ color: "#88948b", fontSize: 18 }}>{siteOrigin.host}</span>
      </div>
    </div>,
    size,
  );
}
