const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

((__a) => { __a.forEach((x) => __out(x)); return __a; })([10, 20, 30]);

((__n, __f) => { for (let __i = 0; __i < __n; __i++) __f(__i); })(Number(3), (i) => __out(i));

((__a) => { __a.forEach((x) => __out(x)); return __a; })([10, 20, 30]);

((__n, __f) => { for (let __i = 0; __i < __n; __i++) __f(__i); })(Number(3), (i) => __out(i));

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWFpbi50cyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIm1haW4uc3BrIl0sInNvdXJjZXNDb250ZW50IjpbIiMjIHBydWViYSBkZSBlYWNoIHkgdGltZXNcblxuWzEwLCAyMCwgMzBdLmVhY2gge3x4fCBwcmludCB4IH1cbjMudGltZXMge3xpfCBwcmludCBpIH1cblxuWzEwLCAyMCwgMzBdLmVhY2ggeyB8eHxcbiAgcHJpbnQgeFxufVxuXG4zLnRpbWVzIHsgfGl8XG4gIHByaW50IGlcbn0iXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IkE7QTtBQUVBO0FBQUE7QUFDQTtBQUFBO0FBRUE7QUFBQTtBQUlBO0FBQUEifQ==
