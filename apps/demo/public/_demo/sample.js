// Leave the bundled Nyx release untouched. In this single-project example,
// the project name, review state and recorded snippets are display only.
const root = document.getElementById("root");
function readOnlyControls() {
  for (const button of root.querySelectorAll("button:is(.target-trigger,.status-trigger,.flow-step):enabled")) {
    button.disabled = true;
    if (button.matches(".target-trigger")) button.removeAttribute("aria-label");
  }
  // Include the visible count in the native link's accessible name.
  root.querySelector('.nav-link[href="/findings"][aria-label]')?.removeAttribute("aria-label");
}
new MutationObserver(readOnlyControls).observe(root, { childList: true, subtree: true });
readOnlyControls();
