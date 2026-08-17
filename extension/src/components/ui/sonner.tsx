import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon, XIcon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      position="top-center"
      closeButton
      icons={{
        success: <CircleCheckIcon className="size-3.5" />,
        info: <InfoIcon className="size-3.5" />,
        warning: <TriangleAlertIcon className="size-3.5" />,
        error: <OctagonXIcon className="size-3.5" />,
        loading: <Loader2Icon className="size-3.5 animate-spin" />,
        close: <XIcon className="size-3" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          "--toast-close-button-start": "unset",
          "--toast-close-button-end": "0",
          "--toast-close-button-transform": "translate(20%, -20%)",
        } as React.CSSProperties
      }
      toastOptions={{
        style: {
          padding: "6px 10px",
          fontSize: "12px",
          gap: "6px",
        },
        classNames: {
          toast: "cn-toast gap-1.5 px-2.5 py-1.5 text-xs",
          title: "text-xs font-medium",
          description: "text-[11px]",
          icon: "[&>svg]:size-3.5",
          closeButton:
            "left-auto! right-0! size-5 translate-x-[20%]! -translate-y-[20%]!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
