var head = document.getElementsByTagName("head")[0];
var currentScript = document.currentScript;
var baseUrl = currentScript ? new URL(".", currentScript.src) : new URL("./", window.location.href);

for (const weight of ["regular", "thin", "light", "bold", "fill", "duotone"]) {
  var link = document.createElement("link");
  link.rel = "stylesheet";
  link.type = "text/css";
  link.href = new URL(`${weight}/style.css`, baseUrl).href;
  head.appendChild(link);
}
