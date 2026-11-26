/* Larkspur help widget. Add before </body>:
   <script src="https://<your-deployment>/embed.js" data-key="<workspace key>" async></script> */
(function () {
  var s = document.currentScript, key = s && s.getAttribute("data-key");
  if (!key) return console.warn("Larkspur widget: missing data-key");
  var origin = new URL(s.src).origin, open = false;
  var btn = document.createElement("button");
  btn.setAttribute("aria-label", "Open help chat");
  btn.style.cssText = "position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;background:#22304a;color:#8fa8e8;box-shadow:0 8px 24px rgba(0,0,0,.2);cursor:pointer;z-index:2147483646;display:grid;place-items:center";
  btn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var frame = document.createElement("iframe");
  frame.title = "Help chat";
  frame.style.cssText = "position:fixed;right:20px;bottom:88px;width:380px;max-width:calc(100vw - 40px);height:580px;max-height:calc(100vh - 120px);border:1px solid #e3e5e0;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.18);z-index:2147483647;display:none;background:#fff";
  function toggle(v) { open = v; frame.style.display = v ? "block" : "none"; if (v && !frame.src) frame.src = origin + "/widget?key=" + encodeURIComponent(key); }
  btn.onclick = function () { toggle(!open); };
  window.addEventListener("message", function (e) { if (e.origin === origin && e.data === "larkspur-widget:close") toggle(false); });
  document.body.appendChild(frame);
  document.body.appendChild(btn);
})();
