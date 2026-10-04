import { DisruptionPage } from "@/components/command/panels/DisruptionPage";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DisruptionPage id={id} />;
}
