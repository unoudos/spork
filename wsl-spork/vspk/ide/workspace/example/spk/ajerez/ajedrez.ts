const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

__out("inicio");

var granos = 1;

var escaque;
for (escaque = 1; escaque <= 65; escaque++) {
  var msg = `En el escaque ${escaque} hay ${granos}`;
  __out(msg);
  granos = (BigInt(granos) * 2n);
}

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYWplZHJlei50cyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbImFqZWRyZXouc3BrIl0sInNvdXJjZXNDb250ZW50IjpbIlxuIyBwMDAxYWplZHJlei5zcGtcblxucHJpbnQoXCJpbmljaW9cIilcblxuZ3Jhbm9zID0gMVxuXG5mb3IgZXNjYXF1ZSBpbiAxLi42NSB7XG4gICAgbXNnID0gZlwiRW4gZWwgZXNjYXF1ZSAje2VzY2FxdWV9IGhheSAje2dyYW5vc31cIlxuICAgIHByaW50KG1zZylcbiAgICBncmFub3MgPSBiaWdpbnQoZ3Jhbm9zKSAqIDJcbn1cblxuIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiJBO0E7QUFHQTtBQUFBO0FBRUE7QUFBQTtBQUVBO0FBQUE7QUFDQTtBQUNBO0FBQ0E7QUFBQTtBQUFBIn0=
