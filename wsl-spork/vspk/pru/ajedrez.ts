const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

__out("inicio");

var granos = 1;

var escaque;
for (escaque = 1; escaque <= 65; escaque++) {
  var msg = `En el escaque ${escaque} hay ${granos}`;
  __out(msg);
  granos = (BigInt(granos) * 2n);
}

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYWplZHJlei50cyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbImFqZWRyZXouc3BrIl0sInNvdXJjZXNDb250ZW50IjpbIiMgcDAwMWFqZWRyZXouc3BrXG5wcmludChcImluaWNpb1wiKVxuXG5ncmFub3MgPSAxXG5cbmZvciBlc2NhcXVlIGluIDEuLjY1IHtcbiAgICBtc2cgPSBcIkVuIGVsIGVzY2FxdWUgI3tlc2NhcXVlfSBoYXkgI3tncmFub3N9XCJcbiAgICBwcmludChtc2cpXG4gICAgZ3Jhbm9zID0gYmlnaW50KGdyYW5vcykgKiAyXG59XG4iXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IkE7QTtBQUNBO0FBQUE7QUFFQTtBQUFBO0FBRUE7QUFBQTtBQUNBO0FBQ0E7QUFDQTtBQUFBO0FBQUEifQ==
