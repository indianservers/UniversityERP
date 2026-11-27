import { FabricObject } from "fabric";

// Existing certificate templates use Fabric 6's top-left positioning.
// Fabric 7 changes these defaults to center; preserve saved page geometry.
FabricObject.ownDefaults.originX = "left";
FabricObject.ownDefaults.originY = "top";

export * from "fabric";
