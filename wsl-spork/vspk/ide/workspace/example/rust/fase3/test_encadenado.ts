const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var notas = [5.5, 8.0, 3.25, 9.5, 6.75, 4.0, 7.5];

__out("suma con +0.5:");

__out((notas.map((n) => (n + 0.5))).reduce((s,x) => s + x, 0));

__out("suma aprobados (>=5):");

__out((notas.filter((n) => (n >= 5.0))).reduce((s,x) => s + x, 0));

__out("nº aprobados:");

__out(((__o0) => ((typeof __o0 === 'string' || Array.isArray(__o0) ? __o0.length : __o0 == null ? 0 : typeof __o0 === 'object' ? Object.keys(__o0).length : String(__o0).length)))(notas.filter((n) => (n >= 5.0))));

__out("cadena triple:");

__out((notas.map((n) => (n + 1.0)).filter((n) => (n > 8.0))).reduce((s,x) => s + x, 0));

__out("máximo tras doblar:");

__out(((__a) => { let __m = -Infinity; for (const __x of __a) { const __v = Number(__x); if (__v !== __v) return NaN; if (__v > __m) __m = __v; } return __m; })([].concat(notas.map((n) => (n * 2.0)))));

var edades = [19, 22, 17, 30, 25, 16, 21];

__out("suma mayores de edad:");

__out((edades.filter((e) => (e >= 18))).reduce((s,x) => s + x, 0));

__out("=== fin encadenado ===");

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidGVzdF9lbmNhZGVuYWRvLnRzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsidGVzdF9lbmNhZGVuYWRvLnNwayJdLCJzb3VyY2VzQ29udGVudCI6WyIjIOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkFxuIyB0ZXN0X2VuY2FkZW5hZG8uc3BrIOKAlCBjYWRlbmFzIGRlIEhPRiBuYXRpdm9zIGZ1c2lvbmFkYXNcbiMgbWFwKC4uLikuc3VtKCkgZGViZSBzZXIgVU4gaXRlcmFkb3I6IGl0ZXIoKS5tYXAoKS5zdW0oKVxuIyBzaW4gbWF0ZXJpYWxpemFyIGVsIFZlYyBpbnRlcm1lZGlvLlxuIyDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZBcblxubm90YXM6IG51bV9hcnJheSA9IFs1LjUsIDguMCwgMy4yNSwgOS41LCA2Ljc1LCA0LjAsIDcuNV1cblxuIyDilIDilIAgbWFwICsgc3VtIChzdW1hIGRlIG5vdGFzIGNvbiArMC41IGNhZGEgdW5hKSDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIBcbnByaW50KFwic3VtYSBjb24gKzAuNTpcIilcbnByaW50KG5vdGFzLm1hcCgtPiB8bnwgeyBuICsgMC41IH0pLnN1bSgpKSAgICAgICAgIyA0NC41ICsgMy41ID0gNDhcblxuIyDilIDilIAgZmlsdGVyICsgc3VtIChzdW1hIHNvbG8gZGUgYXByb2JhZG9zKSDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIDilIBcbnByaW50KFwic3VtYSBhcHJvYmFkb3MgKD49NSk6XCIpXG5wcmludChub3Rhcy5maWx0ZXIoLT4gfG58IHsgbiA+PSA1LjAgfSkuc3VtKCkpICAgICMgNS41KzgrOS41KzYuNzUrNy41ID0gMzcuMjVcblxuIyDilIDilIAgZmlsdGVyICsgbGVuIChjdcOhbnRvcyBhcHJvYmFkb3MpIOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgFxucHJpbnQoXCJuwrogYXByb2JhZG9zOlwiKVxucHJpbnQobm90YXMuZmlsdGVyKC0+IHxufCB7IG4gPj0gNS4wIH0pLmxlbigpKSAgICAjIDVcblxuIyDilIDilIAgbWFwICsgZmlsdGVyICsgc3VtIChjYWRlbmEgZGUgMykg4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSAXG4jIHN1YmUgMSBwdW50bywgcXXDqWRhdGUgY29uIGxvcyA+IDgsIHPDum1hbG9zXG5wcmludChcImNhZGVuYSB0cmlwbGU6XCIpXG5wcmludChub3Rhcy5tYXAoLT4gfG58IHsgbiArIDEuMCB9KS5maWx0ZXIoLT4gfG58IHsgbiA+IDguMCB9KS5zdW0oKSlcbiMgKzEg4oaSIFs2LjUsIDksIDQuMjUsIDEwLjUsIDcuNzUsIDUsIDguNV07ID44IOKGkiBbOSwgMTAuNSwgOC41XTsgc3VtID0gMjhcblxuIyDilIDilIAgbWFwICsgbWF4IOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgOKUgFxucHJpbnQoXCJtw6F4aW1vIHRyYXMgZG9ibGFyOlwiKVxucHJpbnQobm90YXMubWFwKC0+IHxufCB7IG4gKiAyLjAgfSkubWF4KCkpICAgICAgICAjIDkuNSoyID0gMTlcblxuIyDilIDilIAgaW50X2FycmF5IGVuY2FkZW5hZG8g4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSA4pSAXG5lZGFkZXM6IGludF9hcnJheSA9IFsxOSwgMjIsIDE3LCAzMCwgMjUsIDE2LCAyMV1cbnByaW50KFwic3VtYSBtYXlvcmVzIGRlIGVkYWQ6XCIpXG5wcmludChlZGFkZXMuZmlsdGVyKC0+IHxlfCB7IGUgPj0gMTggfSkuc3VtKCkpICAgICMgMTkrMjIrMzArMjUrMjEgPSAxMTdcblxucHJpbnQoXCI9PT0gZmluIGVuY2FkZW5hZG8gPT09XCIpXG4iXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IkE7QTtBQU1BO0FBQUE7QUFHQTtBQUFBO0FBQ0E7QUFBQTtBQUdBO0FBQUE7QUFDQTtBQUFBO0FBR0E7QUFBQTtBQUNBO0FBQUE7QUFJQTtBQUFBO0FBQ0E7QUFBQTtBQUlBO0FBQUE7QUFDQTtBQUFBO0FBR0E7QUFBQTtBQUNBO0FBQUE7QUFDQTtBQUFBO0FBRUE7QUFBQSJ9
