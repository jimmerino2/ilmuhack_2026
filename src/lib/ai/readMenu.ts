import { stallFile } from "../static";
import { chatJson, isMock } from "./provider";
import { systemPrompt } from "./prompts";
import { MenuItemsSchema, type MenuItemsDraft } from "./schemas";

const TASK = `Read the menu photo. Return JSON: {"items": [{"no": number, "nameEn": string, "nameZh": string,
"price"?: number, "sizes"?: {"S": number, "M": number, "B": number}, "range"?: {"min": number, "max": number}}]}.
Copy only what is printed. Leave out any field you cannot read.`;

// P2. The owner confirms the result in the UI.
export async function readMenu(imageBase64: string, mimeType = "image/jpeg"): Promise<MenuItemsDraft> {
  if (isMock()) {
    return stallFile.menu.map(({ no, nameEn, nameZh, price, sizes, range }) => ({
      no, nameEn, nameZh, ...(price !== undefined && { price }), ...(sizes && { sizes }), ...(range && { range }),
    }));
  }
  const out = await chatJson({
    label: "readMenu",
    system: systemPrompt(TASK),
    user: "Read this menu.",
    schema: MenuItemsSchema,
    imageDataUrl: `data:${mimeType};base64,${imageBase64}`,
  });
  return out.items;
}
