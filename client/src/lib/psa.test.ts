import { describe, expect, it } from "vitest";
import { areaOf, csvLine, parsePsaCsv, parseSuaJson, psaNumber, quarterOf } from "./psa";

describe("PSA parsing", () => {
  it("knows Albay, the Bicol region and the Philippines by their PSA names", () => {
    expect(areaOf("....Albay")).toBe("albay");
    expect(areaOf("..REGION V (BICOL REGION)")).toBe("bicol");
    expect(areaOf("PHILIPPINES")).toBe("philippines");
    expect(areaOf("....Camarines Sur")).toBeNull();
    expect(areaOf("..REGION VI (WESTERN VISAYAS)")).toBeNull();
  });

  it("treats '..', blanks and 0.00 as no figure", () => {
    expect(psaNumber("58.61")).toBe(58.61);
    expect(psaNumber("..")).toBeNull();
    expect(psaNumber("")).toBeNull();
    expect(psaNumber("0.00")).toBeNull();
  });

  it("splits quoted CSV fields, commas and quotes inside", () => {
    expect(csvLine('"Okra [Lady\'s finger]","....Albay",1.5,..')).toEqual(["Okra [Lady's finger]", "....Albay", "1.5", ".."]);
    expect(csvLine('"Patola, Native","a ""b""",2')).toEqual(["Patola, Native", 'a "b"', "2"]);
  });

  it("reads monthly prices in commodity-then-place order", () => {
    const csv = [
      '﻿"Geolocation","Commodity","2026 May","2026 June","2026 July"',
      '"..REGION V (BICOL REGION)","Tomato",40.00,42.50,..',
      '"....Albay","Tomato",0.00,45.10,..',
      '"....Sorsogon","Tomato",30.00,31.00,..',
    ].join("\r\n");
    expect(parsePsaCsv(csv)).toEqual([
      { commodity: "Tomato", area: "bicol", year: 2026, period: "May", value: 40 },
      { commodity: "Tomato", area: "bicol", year: 2026, period: "June", value: 42.5 },
      { commodity: "Tomato", area: "albay", year: 2026, period: "June", value: 45.1 },
    ]);
  });

  it("reads quarterly production with the crop first and dotted names", () => {
    const csv = ['"Crop","Geolocation","2026 Quarter1","2026 Quarter2"', '"..Pechay, native","....Albay",590.32,1420.16'].join("\n");
    expect(parsePsaCsv(csv)).toEqual([
      { commodity: "Pechay, native", area: "albay", year: 2026, period: "Quarter1", value: 590.32 },
      { commodity: "Pechay, native", area: "albay", year: 2026, period: "Quarter2", value: 1420.16 },
    ]);
  });

  it("reads tables that put the commodity in the column heading", () => {
    const csv = ['"Geolocation","2026 January Coconut matured","2026 January Pili Nut, with shell"', '"....Albay",10.77,58.34'].join("\n");
    expect(parsePsaCsv(csv)).toEqual([
      { commodity: "Coconut matured", area: "albay", year: 2026, period: "January", value: 10.77 },
      { commodity: "Pili Nut, with shell", area: "albay", year: 2026, period: "January", value: 58.34 },
    ]);
  });

  it("knows quarters written with or without a space", () => {
    expect(quarterOf("Quarter2")).toBe(2);
    expect(quarterOf("Quarter 3")).toBe(3);
    expect(quarterOf("Semester1")).toBeNull();
  });

  it("reads a Supply Utilization Accounts answer: per person and net food disposable, per crop and year", () => {
    const vars = [
      { code: "Commodity", text: "Commodity", values: ["0", "5"], valueTexts: ["Ampalaya", "Cabbage"] },
      { code: "Year", text: "Year", values: ["31", "32"], valueTexts: ["2021", "2022"] },
      { code: "Item", text: "Item", values: ["7", "8"], valueTexts: ["UT Total Net Food Disposable", "UT Per Capita kg/yr"] },
    ];
    const body = {
      data: [
        { key: ["0", "32", "7"], values: ["82113.5"] },
        { key: ["0", "32", "8"], values: ["0.73"] },
        { key: ["5", "31", "8"], values: ["1.04"] },
        { key: ["5", "32", "8"], values: [".."] },
      ],
    };
    expect(parseSuaJson(vars, body)).toEqual([
      { commodity: "Ampalaya", year: 2022, perCapitaKg: 0.73, netFoodTonnes: 82113.5 },
      { commodity: "Cabbage", year: 2021, perCapitaKg: 1.04, netFoodTonnes: null },
    ]);
  });
});
