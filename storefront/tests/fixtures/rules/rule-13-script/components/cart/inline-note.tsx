export function InlineNote() {
  async function save(formData: FormData) {
    "use server";
    return formData.get("note");
  }
  return <form action={save} />;
}
