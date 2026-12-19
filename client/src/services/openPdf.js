import http from "./http";

/**
 * Opens a PDF from the API in a new tab, where it can be printed. Call it straight from a click:
 * the tab is opened before the download starts, otherwise the browser blocks it as a pop-up.
 */
export async function openPdf(url) {
  const tab = window.open("", "_blank");
  if (!tab) throw new Error("Please allow pop-ups to print this document.");
  try {
    const { data } = await http.get(url, { responseType: "blob" });
    const objectUrl = URL.createObjectURL(data);
    tab.location.href = objectUrl;
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  } catch (error) {
    tab.close();
    throw error;
  }
}
