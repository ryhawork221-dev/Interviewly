import { DEFAULT_SCENES, type Scene } from "../../types";
import { looksUnreachable } from "../base";
import { hasCreateAccountForm, hasSignInForm, hasSignInSocialPage, hasAlreadyAppliedPage, hasUploadResumePage } from "./dom";
import { hasMyInformationPage } from "./myInfoForm";
import { isWorkdayAccountCreated } from "./session";
import { WORKDAY_SCENES } from "./scenes/constants";

export function detectScene(): Scene {
  const accountCreated = isWorkdayAccountCreated();
  const createForm = hasCreateAccountForm();
  const signInForm = hasSignInForm();
  const signInSocial = hasSignInSocialPage();
  const uploadResumePage = hasUploadResumePage();
  const myInformationPage = hasMyInformationPage();
  const alreadyApplied = hasAlreadyAppliedPage();

  console.log("[bot] workday detectScene", {
    url: location.href,
    accountCreated,
    createForm,
    signInForm,
    signInSocial,
    uploadResumePage,
    myInformationPage,
    alreadyApplied,
  });

  if (looksUnreachable()) {
    console.log("[bot] workday detectScene → unreachable");
    return DEFAULT_SCENES.unreachable;
  }

  if (alreadyApplied) {
    console.log("[bot] workday detectScene → success (already applied)");
    return DEFAULT_SCENES.success;
  }

  if (accountCreated && signInForm) {
    console.log("[bot] workday detectScene → signIn (account already created)");
    return WORKDAY_SCENES.signIn;
  }

  if (createForm) {
    console.log("[bot] workday detectScene → createAccount");
    return WORKDAY_SCENES.createAccount;
  }

  if (signInSocial) {
    console.log("[bot] workday detectScene → signInSocial");
    return WORKDAY_SCENES.signInSocial;
  }

  if (signInForm) {
    console.log("[bot] workday detectScene → signIn");
    return WORKDAY_SCENES.signIn;
  }

  if (uploadResumePage) {
    console.log("[bot] workday detectScene → uploadResume");
    return WORKDAY_SCENES.uploadResume;
  }

  if (myInformationPage) {
    console.log("[bot] workday detectScene → myInformation");
    return WORKDAY_SCENES.myInformation;
  }

  console.log("[bot] workday detectScene → unknown");
  return DEFAULT_SCENES.unknown;
}
