import assert from "node:assert/strict";
import {
  convertExperienceToMultiPosition,
  experienceDateSortKey,
  normalizeExperience,
  prepareExperienceForTemplate,
  sanitizeExperienceListForWrite,
  sortPositionsReverseChronological,
  validateExperience,
} from "./experience";

function run() {
  assert.equal(experienceDateSortKey("Present"), 999912);
  assert.equal(experienceDateSortKey("01/2016") < experienceDateSortKey("04/2019"), true);
  assert.equal(experienceDateSortKey("May 2010"), 201005);

  const legacy = normalizeExperience({
    title: "Engineer",
    company: "Acme",
    location: "Remote",
    startDate: "01/2020",
    endDate: "Present",
    description: "Built things.",
  });
  assert.deepEqual(legacy.descriptionLines, ["Built things."]);
  assert.equal(legacy.positions, undefined);

  const multi = normalizeExperience({
    title: "Wrong",
    company: "X",
    location: "CA",
    startDate: "05/2010",
    endDate: "04/2019",
    positions: [
      {
        title: "Intern",
        startDate: "05/2010",
        endDate: "12/2010",
        descriptionLines: ["Proto"],
      },
      {
        title: "Manager",
        startDate: "01/2016",
        endDate: "04/2019",
        descriptionLines: ["Led teams"],
      },
    ],
  });
  assert.equal(multi.title, "Manager");
  assert.equal(multi.positions?.[0]?.title, "Manager");

  const sorted = sortPositionsReverseChronological(multi.positions!);
  assert.equal(sorted[0]?.title, "Manager");

  const converted = convertExperienceToMultiPosition(legacy);
  assert.equal(converted.positions?.length, 1);
  assert.equal(converted.descriptionLines, undefined);
  assert.deepEqual(converted.positions?.[0]?.descriptionLines, ["Built things."]);

  const issues = validateExperience({
    title: "A",
    company: "B",
    location: "",
    startDate: "01/2020",
    endDate: "Present",
    descriptionLines: ["ok"],
    positions: [
      {
        title: "A",
        startDate: "01/2020",
        endDate: "Present",
        descriptionLines: ["also"],
      },
    ],
  });
  assert.ok(issues.some((i) => i.message.includes("both")));

  const written = sanitizeExperienceListForWrite([legacy, multi]);
  assert.equal(written.length, 2);
  assert.ok(written[0]?.descriptionLines?.length);
  assert.ok(written[1]?.positions?.length);
  assert.equal(written[1]?.descriptionLines, undefined);

  const prepared = prepareExperienceForTemplate(written[1]!);
  assert.equal(prepared.hasPositions, true);
  assert.ok((prepared.descriptionLines?.length ?? 0) > 0);
  assert.ok((prepared.description ?? "").includes("Manager"));

  console.log("experience.test.ts: all assertions passed");
}

run();
