// Each example pairs an illustrated outcome with its sample finding.
export const examples = [
  {
    id: "java", language: "Java",
    title: "A public download could expose private files.",
    why: "Nyx found no check that the file is in the public folder.",
    description: "A private invoice appears beside a brochure in public downloads.",
    steps: [
      { file: "FileController.java:7", action: "A visitor requests a download." },
      { file: "Storage.java:7", action: "The server opens a private invoice." },
    ],
  },
  {
    id: "python", language: "Python",
    title: "One search could expose other accounts.",
    why: "The database can read a customer ID as an instruction.",
    description: "A search for customer 104 returns three profiles, including 105 and 106.",
    steps: [
      { file: "views.py:8", action: "Support looks up customer 104." },
      { file: "db.py:6", action: "The database returns three profiles." },
    ],
  },
  {
    id: "go", language: "Go",
    title: "A link preview could reach a private server.",
    why: "Nyx found no check for private network addresses.",
    description: "A public chat shows a preview of the internal payroll page.",
    steps: [
      { file: "handler.go:6", action: "A visitor posts a link in a public chat." },
      { file: "fetch.go:6", action: "The preview loads a private page." },
    ],
  },
  {
    id: "typescript", language: "TypeScript",
    title: "A customer could edit someone else’s order.",
    why: "Nyx found no check that the order belongs to Sam.",
    description: "Jo’s parcel has a shipping label with Jo’s address crossed out and Sam’s address in its place.",
    steps: [
      { file: "orders.ts:18", action: "Sam changes the delivery address." },
      { file: "store.ts:42", action: "The store saves it on Jo’s order." },
    ],
  },
] as const;
