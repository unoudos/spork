export type TemplateSpan =
  | { kind: 'text'; raw: string }
  | { kind: 'expr'; node: Node };

export type ParamDef = {
  name: string;
  defaultValue?: Node;
  splat?: boolean;
  typeName?: string;   // anotación opcional: def f(x: int, s: str)
};

export type Node =
  | { type: 'Program'; body: Node[]; line?: number }
  | { type: 'FunctionDef'; name: string; params: ParamDef[]; body: Node[]; line?: number }
  | { type: 'AsyncFunctionDef'; name: string; params: ParamDef[]; body: Node[]; line?: number }
  | { type: 'Return'; value?: Node; line?: number }
  | { type: 'Break'; line?: number }
  | { type: 'Continue'; line?: number }
  | { type: 'Yield'; value?: Node; line?: number }
  | { type: 'Await'; argument: Node; line?: number }
  | { type: 'Block'; params: string[]; body: Node[]; line?: number }
  | { type: 'Lambda'; params: ParamDef[]; body: Node[]; line?: number }
  | { type: 'Call'; name: string; args: Node[]; isMethod?: boolean; object?: Node; line?: number }
  | { type: 'IfStatement'; test: Node; consequent: Node[]; alternate?: Node[]; line?: number }
  | { type: 'WhileLoop'; test: Node; body: Node[]; line?: number }
  | { type: 'ForLoop'; var: string; iterable: Node; body: Node[]; line?: number }
  | { type: 'BeginRescue'; body: Node[]; rescue: Node[]; ensure?: Node[]; rescueVar?: string; rescueType?: string; line?: number }
  | { type: 'CaseStatement'; subject: Node; whens: Array<{ ranges: Node[]; body: Node[] }>; otherwise?: Node[]; line?: number }
  | { type: 'Assign'; name: string; value: Node; line?: number }
  | { type: 'IndexAssign'; object: Node; key: Node; value: Node; line?: number }
  | { type: 'DestructureAssign'; names: string[]; value: Node; line?: number }
  | { type: 'CompoundAssign'; name: string; op: string; value: Node; line?: number }
  | { type: 'SelfAssign'; attr: string; value: Node; line?: number }
  | { type: 'PropAssign'; object: Node; prop: string; value: Node; line?: number }
  | { type: 'Ternary'; test: Node; consequent: Node; alternate: Node; line?: number }
  | { type: 'BinaryOp'; op: string; left: Node; right: Node; line?: number }
  | { type: 'UnaryOp'; op: string; argument: Node; line?: number }
  | { type: 'PostfixOp'; op: '++' | '--'; argument: Node; line?: number }
  | { type: 'PrefixIncDec'; op: '++' | '--'; argument: Node; line?: number }
  | { type: 'RangeOp'; op: '...' | '..'; from: Node; to: Node; line?: number }
  | { type: 'ArrayLiteral'; elements: Node[]; line?: number }
  | { type: 'TupleLiteral'; elements: Node[]; line?: number }
  | { type: 'HashLiteral'; pairs: Array<[Node, Node]>; line?: number }
  | { type: 'IndexAccess'; object: Node; key: Node; line?: number }
  | { type: 'SliceAccess'; object: Node; from?: Node; to?: Node; step?: Node; line?: number }
  | { type: 'PropAccess'; object: Node; prop: string; line?: number }
  | { type: 'Literal'; value: string; line?: number }
  | { type: 'InterpolatedString'; spans: TemplateSpan[]; line?: number }
  | { type: 'Identifier'; name: string; line?: number }
  | { type: 'RawHtml'; code: string; useFile?: string; line?: number }
  | { type: 'RawJs';   code: string; useFile?: string; line?: number }
  | { type: 'RawBun';  code: string; params: string[]; useFile?: string; line?: number }
  | { type: 'RawPython'; code: string; useFile?: string; line?: number }
  | { type: 'RawRust';   code: string; useFile?: string; line?: number }
  | { type: 'Pipe'; left: Node; right: Node; line?: number }
  | { type: 'Spread'; argument: Node; line?: number }
  | { type: 'KwargsSpread'; argument: Node; line?: number }
  | { type: 'Import'; path: string; names?: string[]; alias?: string; assembly?: string; line?: number }
  | { type: 'StructDef'; name: string; fields: Array<{ name: string; typeName: string }>; line?: number }
  | { type: 'EnumDef'; name: string; variants: string[]; line?: number }
  | { type: 'TypedAssign'; name: string; typeName: string; value: Node; line?: number }
  | { type: 'TargetBlock'; target: string; body: Node[]; line?: number }
  | { type: 'ListComp'; expr: Node; var: string; iterable: Node; cond?: Node; line?: number }
  | { type: 'DictComp'; key: Node; value: Node; var: string; iterable: Node; cond?: Node; line?: number };

export type StateVar = {
  name:     string;
  value:    Node;
  computed: boolean;   // true si el valor referencia otras vars de estado
};

export type UIProp = {
  name:  string;
  value: Node;
};

// Nodos UI que se añaden al tipo Node principal
export type UINode =
  | { type: 'AppDef';
      name:  string;
      pages: Node[];
      components: Node[];
      line?: number }

  | { type: 'PageDef';
      name:  string;
      route: string;
      body:  Node[];
      line?: number }

  | { type: 'ComponentDef';
      name:   string;
      params: string[];
      body:   Node[];
      line?:  number }

  | { type: 'ComponentCall';
      name:  string;
      props: UIProp[];
      children?: Node[];   // contenido entre las llaves de la llamada que no es `prop: valor` → va donde el componente pone `slot`
      line?: number }

  | { type: 'UISlot';      // `slot` dentro de un component: aquí se emiten los hijos de la llamada
      line?: number }

  | { type: 'StateDef';
      vars: StateVar[];
      line?: number }

  | { type: 'StateLoadDef';
      body: Node[];
      line?: number }

  | { type: 'LoadServerDef';
      body: Node[];
      line?: number }

  | { type: 'UIElement';
      tag:      string;
      id?:      string;
      props:    UIProp[];
      events:   UIProp[];   // onClick → { count = count + 1 }
      children: Node[];
      line?:    number }

  | { type: 'UIText';
      value: Node;
      line?: number }

  | { type: 'UIIf';
      test:       Node;
      consequent: Node[];
      alternate?: Node[];
      line?:      number }

  | { type: 'UIFor';
      var:      string;
      iterable: Node;
      body:     Node[];
      line?:    number }

  | { type: 'UIVisible';
      test:   Node;
      target: string;
      line?:  number }

  | { type: 'SketchDef';
      use?:  string;       // ruta a archivo .spk externo: sketch { use: "q5_sketch.spk" }
      body:  Node[];       // def setup(){}, def draw(){}, variables, etc.
      line?: number };

// Extender Node para incluir UINode
export type AnyNode = Node | UINode;

// Tags UI válidos en SporkWeb
export const UI_TAGS = new Set([
  'div', 'section', 'header', 'footer', 'main', 'nav', 'aside', 'article',
  'row', 'col', 'stack', 'hstack', 'vstack', 'grid', 'card', 'container',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'text', 'label',
  'strong', 'em', 'code', 'pre', 'blockquote',
  'button', 'input', 'textarea', 'select', 'option', 'checkbox', 'radio',
  'switch', 'slider', 'form',
  'img', 'video', 'audio', 'icon',
  'ul', 'ol', 'li', 'table', 'tr', 'td', 'th',
  'link', 'badge', 'alert', 'modal', 'tooltip', 'tabs', 'tab',
  'chart', 'progress', 'spinner', 'avatar', 'divider',
]);
