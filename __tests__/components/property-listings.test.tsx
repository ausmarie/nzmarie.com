import React from "react";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import PropertyListings from "../../components/PropertyListings";

vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    ...rest
  }: React.ImgHTMLAttributes<HTMLImageElement> & { src: string; alt: string }) => (
     
    <img src={typeof src === "string" ? src : ""} alt={alt} {...rest} />
  ),
}));

afterEach(cleanup);

function getCards(): HTMLElement[] {
  return screen
    .getAllByRole("button", { name: /View Details/i })
    .map((btn) => btn.closest(".rt-Card") as HTMLElement);
}

function getCardTitles(): string[] {
  return getCards().map(
    (card) => within(card).getAllByRole("heading", { level: 3 })[0].textContent?.trim() ?? ""
  );
}

describe("PropertyListings", () => {
  it("renders 5 property cards with 22 Asbury Crescent first (top-left)", () => {
    render(<PropertyListings />);
    const titles = getCardTitles();
    expect(titles).toHaveLength(5);
    expect(titles[0]).toBe("22 Asbury Crescent, Campbells Bay");
    expect(titles[1]).toBe("2/21 Birdwood Crescent, Parnell, Auckland");
    expect(titles).not.toContain("198 Sievers Grove, Cannons Creek, Porirua");
  });

  it("keeps the existing properties in order after 22 Asbury Crescent", () => {
    render(<PropertyListings />);
    const titles = getCardTitles();
    expect(titles[2]).toBe("1 Wake Road, Coatesville, Rodney");
    expect(titles[3]).toBe("62 Lord Street, STOKES VALLEY, Lower Hutt City");
    expect(titles[4]).toBe("1b Arawa Road, Hataitai, Wellington");
  });

  it("shows 22 Asbury Crescent first with its first image and sale details", () => {
    render(<PropertyListings />);
    const card = getCards().find(c =>
      within(c).getByRole("heading", { level: 3 }).textContent?.includes("22 Asbury Crescent")
    )!;

    expect(card.style.width).toBe("100%");
    expect(within(card).getByAltText("22 Asbury Crescent, Campbells Bay").getAttribute("src")).toContain(
      "First-图片_20261208194953_1309_3.jpg"
    );
    expect(within(card).getByText("Triple School Zones | Rare 1,232m²")).toBeTruthy();
    expect(within(card).getByText("4 Bedrooms")).toBeTruthy();
    expect(within(card).getByText("3 Bathrooms")).toBeTruthy();
    expect(within(card).getByText("3 Parking")).toBeTruthy();
    expect(within(card).getByText("Floor Area 188m²")).toBeTruthy();
    expect(within(card).getByText("Land Area 1232m²")).toBeTruthy();
  });

  it("uses the updated section heading", () => {
    render(<PropertyListings />);
    expect(screen.getByRole("heading", { level: 2, name: "Selected Track Record & Active Listings" })).toBeTruthy();
  });

  it("shows 10 distinct Birdwood gallery images", () => {
    render(<PropertyListings />);
    const birdwoodCard = getCards().find((card) =>
      within(card).getByRole("heading", { level: 3 }).textContent?.includes("2/21 Birdwood")
    )!;
    fireEvent.click(within(birdwoodCard).getByRole("button", { name: /View Details/i }));

    const modal = within(
      screen.getByRole("heading", {
        level: 2,
        name: "2/21 Birdwood Crescent, Parnell, Auckland",
      }).closest(".rt-Box") as HTMLElement
    );
    const thumbnails = Array.from({ length: 10 }, (_, index) =>
      modal.getByRole("img", { name: `2/21 Birdwood Crescent, Parnell, Auckland ${index + 1}` })
    );
    const imagePaths = [
      "/img/2-21 Birdwood Crescent/3572532814289677914.jpg",
      "/img/2-21 Birdwood Crescent/15551503651520434293.jpg",
      "/img/2-21 Birdwood Crescent/16826307826035928740.jpg",
      "/img/2-21 Birdwood Crescent/17788050255602213793.jpg",
      "/img/2-21 Birdwood Crescent/6699321839574534448.jpg",
      "/img/2-21 Birdwood Crescent/676639201456968117.jpg",
      "/img/2-21 Birdwood Crescent/7295482908688743948.jpg",
      "/img/2-21 Birdwood Crescent/800049948936793181.jpg",
      "/img/2-21 Birdwood Crescent/8044476125041428350.jpg",
      "/img/2-21 Birdwood Crescent/9204007423387956900.jpg",
    ];

    expect(thumbnails.map((image) => image.getAttribute("src"))).toEqual(imagePaths);
  });

  it("shows Sold badge on 1b Arawa Road card", () => {
    render(<PropertyListings />);
    const card = getCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("1b Arawa Road"))!;
    expect(within(card).getAllByText("Sold").length).toBeGreaterThan(0);
  });

  it("shows only Sold on 62 Lord Street card without the deadline date", () => {
    render(<PropertyListings />);
    const card = getCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("62 Lord Street"))!;
    expect(within(card).getAllByText("Sold", { exact: true })).toHaveLength(2);
    expect(within(card).queryByText(/Sold Wednesday 12 November 2025/)).toBeNull();
  });

  it("shows Negotiation price, For Sale badge, Lifestyle Section and land area on 1 Wake Road card", () => {
    render(<PropertyListings />);
    const card = getCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("1 Wake Road"))!;
    expect(within(card).getByText("Negotiation")).toBeTruthy();
    expect(within(card).getAllByText("For Sale").length).toBeGreaterThan(0);
    expect(within(card).getByText("Lifestyle Section")).toBeTruthy();
    expect(within(card).getByText(/10,000m²/)).toBeTruthy();
  });

  it("shows video play button on 1 Wake Road card (has videoUrl)", () => {
    render(<PropertyListings />);
    const card = getCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("1 Wake Road"))!;
    const playButton = within(card).getByRole("button", { name: /Play video/i });
    expect(playButton).toBeTruthy();

    fireEvent.click(playButton);

    const player = within(card).getByTitle("1 Wake Road, Coatesville, Rodney video player") as HTMLIFrameElement;
    expect(player.src).toBe(
      "https://www.youtube-nocookie.com/embed/TcFgLRdiLPM?autoplay=1&playsinline=1"
    );
    expect(within(card).queryByRole("button", { name: /Play video/i })).toBeNull();
    expect(within(card).getByRole("button", { name: /Close video/i })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: /1 Wake Road/ })).toBeNull();

    fireEvent.click(within(card).getByRole("button", { name: /Close video/i }));
    expect(within(card).queryByTitle(/video player/i)).toBeNull();
    expect(within(card).getByRole("button", { name: /Play video/i })).toBeTruthy();
  });

  it("does not show video play button on cards without videoUrl", () => {
    render(<PropertyListings />);
    const card = getCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("62 Lord Street"))!;
    // Should not have a play button
    expect(within(card).queryByRole("button", { name: /Play video/i })).toBeNull();
  });

  it("does not render bed/bath/parking/floor counts for the bare section", () => {
    render(<PropertyListings />);
    const card = getCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("1 Wake Road"))!;
    expect(within(card).queryByText(/Bedrooms/)).toBeNull();
    expect(within(card).queryByText(/Bathrooms/)).toBeNull();
    expect(within(card).queryByText(/Parking/)).toBeNull();
    expect(within(card).queryByText(/Floor Area/)).toBeNull();
  });

  it("shows bed counts on house cards", () => {
    render(<PropertyListings />);
    const card = getCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("62 Lord Street"))!;
    expect(within(card).getByText(/3 Bedrooms/)).toBeTruthy();
  });

  it("opens details modal for 1 Wake Road with YouTube embed and realestate.co.nz link", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const iframe = screen.getByTitle(/1 Wake Road.*video/i) as HTMLIFrameElement;
    expect(iframe.src).toBe("https://www.youtube-nocookie.com/embed/TcFgLRdiLPM");
    const link = screen.getByRole("link", { name: /realestate\.co\.nz/i }) as HTMLAnchorElement;
    expect(link.href).toBe(
      "https://www.realestate.co.nz/43134985/rural/sale/1-wake-road-coatesville"
    );
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
  });

  it("modal for 1 Wake Road omits bed/bath but shows land and Lifestyle Section", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = within(
      screen.getByRole("heading", { level: 2, name: /1 Wake Road, Coatesville, Rodney/i })
        .closest(".rt-Box") as HTMLElement
    );
    expect(modal.getByText(/Land Area/)).toBeTruthy();
    expect(modal.getByText("Lifestyle Section")).toBeTruthy();
    expect(modal.queryByText(/Bedrooms/)).toBeNull();
  });

  it("does not show video/listing sections on properties without them", () => {
    render(<PropertyListings />);
    const lordStreetBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("62 Lord Street")
    );
    fireEvent.click(lordStreetBtn!);
    expect(screen.queryByTitle(/video/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /realestate\.co\.nz/i })).toBeNull();
  });
});

describe("PropertyListings zh (/cn)", () => {
  function getZhCards(): HTMLElement[] {
    return screen
      .getAllByRole("button", { name: /查看详情/ })
      .map((btn) => btn.closest(".rt-Card") as HTMLElement);
  }

  it("keeps property titles in English but translates internal content", () => {
    render(<PropertyListings lang="zh" />);
    const titles = getZhCards().map(
      (card) => within(card).getAllByRole("heading", { level: 3 })[0].textContent?.trim() ?? ""
    );
    expect(titles[0]).toBe("22 Asbury Crescent, Campbells Bay");
    expect(titles[1]).toBe("2/21 Birdwood Crescent, Parnell, Auckland");
    expect(titles[2]).toBe("1 Wake Road, Coatesville, Rodney");
    expect(titles[3]).toBe("62 Lord Street, STOKES VALLEY, Lower Hutt City");
    expect(titles[4]).toBe("1b Arawa Road, Hataitai, Wellington");
    expect(titles).toHaveLength(5);
    expect(titles).not.toContain("198 Sievers Grove, Cannons Creek, Porirua");
  });

  it("uses the translated section heading", () => {
    render(<PropertyListings lang="zh" />);
    expect(screen.getByRole("heading", { level: 2, name: "精选成交与在售房源" })).toBeTruthy();
  });

  it("shows the translated 22 Asbury Crescent card data", () => {
    render(<PropertyListings lang="zh" />);
    const card = getZhCards().find(c =>
      within(c).getByRole("heading", { level: 3 }).textContent?.includes("22 Asbury Crescent")
    )!;

    expect(card.style.width).toBe("100%");
    expect(within(card).getByText("4 卧室")).toBeTruthy();
    expect(within(card).getByText("3 卫浴")).toBeTruthy();
    expect(within(card).getByText("3 车位")).toBeTruthy();
    expect(within(card).getByText("室内面积 188m²")).toBeTruthy();
    expect(within(card).getByText("土地面积 1232m²")).toBeTruthy();
    expect(within(card).getByText("三大名校学区 | 罕有的 1,232 平方米土地")).toBeTruthy();
  });

  it("translates 1 Wake Road card: Negotiation→价格面议, Lifestyle Section→生活区分契土地, Chinese description", () => {
    render(<PropertyListings lang="zh" />);
    const card = getZhCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("1 Wake Road"))!;
    expect(within(card).getByText("价格面议")).toBeTruthy();
    expect(within(card).getByText("生活区分契土地")).toBeTruthy();
    expect(within(card).getByText(/Coatesville 生活方式/)).toBeTruthy();
    expect(within(card).queryByText("Negotiation")).toBeNull();
    expect(within(card).queryByText("Lifestyle Section")).toBeNull();
  });

  it("shows Chinese status labels via translations", () => {
    render(<PropertyListings lang="zh" />);
    const cards = getZhCards();
    expect(within(cards[2]).getAllByText("待售").length).toBeGreaterThan(0);
    expect(within(cards[1]).getAllByText("已售").length).toBeGreaterThan(0);
  });

  it("translates 62 Lord Street card with Chinese description and CV price", () => {
    render(<PropertyListings lang="zh" />);
    const card = getZhCards().find(c => within(c).getByRole("heading", { level: 3 }).textContent?.includes("62 Lord Street"))!;
    expect(within(card).getByText(/属于您的一片自然天地/)).toBeTruthy();
    expect(within(card).getByText(/估值/)).toBeTruthy();
    expect(within(card).getAllByText("已售", { exact: true })).toHaveLength(2);
    expect(within(card).queryByText(/已售 2025年11月12日/)).toBeNull();
  });

  it("hides 198 Sievers Grove", () => {
    render(<PropertyListings lang="zh" />);
    expect(screen.queryByRole("heading", { level: 3, name: "198 Sievers Grove, Cannons Creek, Porirua" })).toBeNull();
  });

  it("opens modal with Chinese details for 1 Wake Road, title stays English, video/link preserved", () => {
    render(<PropertyListings lang="zh" />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /查看详情/ }).find((btn, idx) => 
      getZhCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const heading = screen.getByRole("heading", {
      level: 2,
      name: /1 Wake Road, Coatesville, Rodney/,
    });
    expect(heading).toBeTruthy();
    const modal = within(heading.closest(".rt-Box") as HTMLElement);
    expect(modal.getAllByText(/生活区分契土地/).length).toBeGreaterThan(0);
    expect(modal.getByText(/土地面积/)).toBeTruthy();
    expect(modal.queryByText(/Bedrooms/)).toBeNull();
    const iframe = screen.getByTitle(/1 Wake Road.*video/i) as HTMLIFrameElement;
    expect(iframe.src).toBe("https://www.youtube-nocookie.com/embed/TcFgLRdiLPM");
    expect(screen.getByRole("link", { name: /realestate\.co\.nz/i })).toBeTruthy();
    expect(modal.getByText(/房源编号 # 941361/)).toBeTruthy();
  });

  it("translates modal open homes and deadline for 62 Lord Street", () => {
    render(<PropertyListings lang="zh" />);
    const lordStreetBtn = screen.getAllByRole("button", { name: /查看详情/ }).find((btn, idx) => 
      getZhCards()[idx]?.querySelector("h3")?.textContent?.includes("62 Lord Street")
    );
    fireEvent.click(lordStreetBtn!);
    expect(screen.getAllByText(/2025年11月1日 星期六/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2025年11月12日 星期三/).length).toBeGreaterThan(0);
  });

  it("keeps zh-specific labels for video and listing headings in modal", () => {
    render(<PropertyListings lang="zh" />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /查看详情/ }).find((btn, idx) => 
      getZhCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    expect(screen.getByText("视频")).toBeTruthy();
    expect(screen.getByText("外部房源")).toBeTruthy();
    expect(screen.getByRole("link", { name: /realestate\.co\.nz/ })).toBeTruthy();
  });
});

describe("PropertyDetails image gallery arrows", () => {
  function getModalBox(): HTMLElement {
    return screen
      .getByRole("heading", { level: 2, name: /1 Wake Road, Coatesville, Rodney/ })
      .closest(".rt-Box") as HTMLElement;
  }

  it("shows prev/next arrows inside the image on multi-image properties", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = getModalBox();
    expect(within(modal).getByRole("button", { name: "Next image" })).toBeTruthy();
    expect(within(modal).getByRole("button", { name: "Previous image" })).toBeTruthy();
  });

  it("next arrow advances the main image", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = getModalBox();
    const mainImage = within(modal).getByAltText("1 Wake Road, Coatesville, Rodney") as HTMLImageElement;
    expect(mainImage.src).toContain("photo-01.jpg");
    fireEvent.click(within(modal).getByRole("button", { name: "Next image" }));
    expect(mainImage.src).toContain("concept.jpg");
  });

  it("concept image is second in the gallery, followed by photo-11", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = getModalBox();
    const mainImage = within(modal).getByAltText("1 Wake Road, Coatesville, Rodney") as HTMLImageElement;
    fireEvent.click(within(modal).getByRole("button", { name: "Next image" }));
    expect(mainImage.src).toContain("concept.jpg");
    fireEvent.click(within(modal).getByRole("button", { name: "Next image" }));
    expect(mainImage.src).toContain("photo-11.jpg");
  });

  it("previous arrow wraps to the last image from the first", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = getModalBox();
    const mainImage = within(modal).getByAltText("1 Wake Road, Coatesville, Rodney") as HTMLImageElement;
    expect(mainImage.src).toContain("photo-01.jpg");
    fireEvent.click(within(modal).getByRole("button", { name: "Previous image" }));
    expect(mainImage.src).toContain("photo-16.jpg");
  });

  it("next arrow wraps from the last image to the first", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = getModalBox();
    const mainImage = within(modal).getByAltText("1 Wake Road, Coatesville, Rodney") as HTMLImageElement;
    for (let i = 0; i < 7; i++) {
      fireEvent.click(within(modal).getByRole("button", { name: "Next image" }));
    }
    expect(mainImage.src).toContain("photo-16.jpg");
    fireEvent.click(within(modal).getByRole("button", { name: "Next image" }));
    expect(mainImage.src).toContain("photo-01.jpg");
  });

  it("arrow clicks do not trigger the image click-to-advance twice", () => {
    render(<PropertyListings />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = getModalBox();
    const mainImage = within(modal).getByAltText("1 Wake Road, Coatesville, Rodney") as HTMLImageElement;
    fireEvent.click(within(modal).getByRole("button", { name: "Next image" }));
    expect(mainImage.src).toContain("concept.jpg");
  });

  it("does not show arrows on single-image properties", () => {
    render(<PropertyListings />);
    const arawaBtn = screen.getAllByRole("button", { name: /View Details/i }).find((btn, idx) => 
      getCards()[idx]?.querySelector("h3")?.textContent?.includes("1b Arawa Road")
    );
    fireEvent.click(arawaBtn!);
    expect(screen.queryByRole("button", { name: "Next image" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Previous image" })).toBeNull();
  });

  it("shows Chinese arrow labels when lang is zh", () => {
    render(<PropertyListings lang="zh" />);
    const wakeRoadBtn = screen.getAllByRole("button", { name: /查看详情/ }).find((btn) =>
      btn.closest(".rt-Card")?.querySelector("h3")?.textContent?.includes("1 Wake Road")
    );
    fireEvent.click(wakeRoadBtn!);
    const modal = within(
      screen
        .getByRole("heading", { level: 2, name: /1 Wake Road, Coatesville, Rodney/ })
        .closest(".rt-Box") as HTMLElement
    );
    expect(modal.getByRole("button", { name: "下一张图片" })).toBeTruthy();
    expect(modal.getByRole("button", { name: "上一张图片" })).toBeTruthy();
  });
});
