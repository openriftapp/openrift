import { describe, expect, it } from "vitest";

import { countryFromAddress } from "./address-country.js";

describe("countryFromAddress", () => {
  it.each([
    ["50 Church Street\nBLACKBURN\nBB1 5AL\nUNITED KINGDOM", "GB"],
    ["2235 Louisville Avenue\nMONROE, LA 71201\nUNITED STATES", "US"],
    ["80 MARKETPLACE AVENUE\nOTTAWA ON K2J 5G3\nCANADA", "CA"],
    ["1180 Condell\n7500000 PROVIDENCIA\nRegión Metropolitana\nCHILE", "CL"],
    ["Dolní Valy\n695 01 HODONÍN 1\nCZECH REP.", "CZ"],
    ["DEBRECEN\n7 KOSSUTH UTCA\n4024\nHUNGARY (Rep.)", "HU"],
    ["23 Danila Kiša\nNOVI SAD\nREPUBLIC OF SERBIA", "RS"],
    ["136/4A Đường Nguyễn Tri Phương\nTHÀNH PHỐ HỒ CHÍ MINH\nVIET NAM", "VN"],
  ])("reads a postal label with the country on its own line: %j", (address, iso) => {
    expect(countryFromAddress(address)).toBe(iso);
  });

  it.each([
    ["General Luna Street, Dipolog City, IX, 7100, PH", "PH"],
    ["50 Church Street, Blackburn, England, BB1 5AL, GB", "GB"],
    ["37 The Arcade, Barnsley S70 2QP, Barnsley, England, GB", "GB"],
    ["15250 South Tamiami Trail, Fort Myers, FL, US", "US"],
  ])("reads a trailing ISO code: %j", (address, iso) => {
    expect(countryFromAddress(address)).toBe(iso);
  });

  it.each([
    ["150 Above Bar St, Southampton SO14 7DU, UK", "GB"],
    ["4096 Walker Rd, Windsor, ON N8W 3T5, Canada", "CA"],
    ["Barsha Rd - Al Barsha First - Dubai - United Arab Emirates", "AE"],
    ["61 St James St, San Fernando, Trinidad and Tobago", "TT"],
    ["No. 70 165th St, Yangon 11211, Myanmar (Burma)", "MM"],
    ["1025 W Tunnel Blvd, Houma, LA 70360, USA Suite C", "US"],
    ["37 NW 166th St, Miami, FL 33169, EE. UU.", "US"],
  ])("reads a one-line address: %j", (address, iso) => {
    expect(countryFromAddress(address)).toBe(iso);
  });

  it.each([
    ["Hauptplatz 1, 8010 Graz, Österreich", "AT"],
    ["Křenová 35, 602 00 Brno-střed, Česko", "CZ"],
    ["Μεγ. Αλεξάνδρου 6, Λάρισα 412 22, Ελλάδα", "GR"],
    ["Instrumentvägen 2, 126 53 Hägersten, Sverige", "SE"],
    ["Partyzantów 80, 80-254 Gdańsk, Pologne", "PL"],
    ["Atatürk Cd. 1, 34710 Kadıköy/İstanbul, Türkiye", "TR"],
    ["대한민국 전라남도 목포시 산정로238번길 6", "KR"],
    ["香港九龍尖沙咀彌敦道63號", "HK"],
    ["330台灣桃園市桃園區文化里中華路43號2樓", "TW"],
    ["79 ถ. พระรามที่ 1 กรุงเทพมหานคร 10330 ประเทศไทย", "TH"],
    ["5370 Schaefer Ave ste k, Chino, CA 91710美国", "US"],
  ])("reads the country in other languages: %j", (address, iso) => {
    expect(countryFromAddress(address)).toBe(iso);
  });

  it.each([
    ["865 Mountbatten Rd, Singapore 437844", "SG"],
    ["33F Triton Drive, Rosedale, Auckland 0632, New Zealand", "NZ"],
    ["Bethlen u. 1, 4026 Magyarország", "HU"],
    ["251 Rue de Beggen, 1221 Beggen Luxembourg", "LU"],
    ["Mykulynetska St, 10, Ivano-Frankivs'k, Ukraine, 76000", "UA"],
    ["South Korea, Daegu, Dong-gu, Songna-ro, 66 3층", "KR"],
  ])("finds the country next to a postal code, or first: %j", (address, iso) => {
    expect(countryFromAddress(address)).toBe(iso);
  });

  it("reads a US state with a ZIP code, never the state as a country", () => {
    expect(countryFromAddress("1500 J Street, Sacramento, CA 95814")).toBe("US");
    expect(countryFromAddress("64-17 39th Ave Woodside, NY 11377-1234")).toBe("US");
    expect(countryFromAddress("123 Main St, Springfield, IL")).toBeNull();
    expect(countryFromAddress("801 16th Street, Denver, CO")).toBeNull();
    expect(countryFromAddress("Calle 50, Panama City, PA")).toBeNull();
  });

  it("does not take a US state for the country of the same name", () => {
    expect(countryFromAddress("Peachtree St, Atlanta, Georgia")).toBeNull();
    expect(countryFromAddress("Central Ave, Albuquerque, New Mexico")).toBeNull();
    expect(countryFromAddress("Main St, Newark, New Jersey")).toBeNull();
    expect(countryFromAddress("24 Halkett Pl, St Helier, Jersey")).toBe("JE");
  });

  it("returns null when the address names no country", () => {
    expect(countryFromAddress("123 Main St, Springfield, 62704, ZZ")).toBeNull();
    expect(countryFromAddress("Via Giardini 5, Ragusa")).toBeNull();
    expect(countryFromAddress("Somewhere on Runeterra")).toBeNull();
    expect(countryFromAddress("76000")).toBeNull();
    expect(countryFromAddress(" \n ")).toBeNull();
    expect(countryFromAddress("")).toBeNull();
    expect(countryFromAddress(null)).toBeNull();
  });
});
