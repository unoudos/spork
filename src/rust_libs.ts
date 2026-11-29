// rust_libs.ts — runtime.rs y prelude.rs embebidos (Bun los importa como texto; también dentro de `bun build --compile`).
// Los .rs se siguen editando en libs/rust/; solo spork_rs.ts / spork_wasi.ts importan este módulo, así que
// solo se cargan cuando el target es #@rs o #@wasi.
// @ts-ignore
import RUNTIME_RS from './libs/rust/runtime.rs' with { type: 'text' };
// @ts-ignore
import PRELUDE_RS from './libs/rust/prelude.rs' with { type: 'text' };

export const RUST_LIBS: Record<'runtime.rs' | 'prelude.rs', string> = { 'runtime.rs': RUNTIME_RS, 'prelude.rs': PRELUDE_RS };
