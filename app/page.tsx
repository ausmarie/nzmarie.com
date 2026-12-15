import MainPageContent from "../components/MainPageContent";
import PageViewTracker from "@/components/PageViewTracker";

export const revalidate = 300;

export default async function Home() {
  return (
    <>
      <PageViewTracker pageType="home" language="en" />
      <MainPageContent lang="en" marketReportsHref="/market-reports?lang=en" />
    </>
  );
}
