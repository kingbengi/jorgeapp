from django.db import models


class Cargo(models.TextChoices):
    """Cargos laborales del sistema (bodega y taller).

    Son independientes de los roles técnicos (``users.Rol``): un cargo describe
    la posición de la persona; los roles y los permisos de Django controlan el
    acceso. ``ADMINISTRADOR`` permanece como rol de acceso superior y, por lo
    tanto, no es un cargo. ``MECANICO`` es un cargo operativo del taller: no
    otorga jerarquía ni permisos adicionales.
    """

    BODEGUERO = "BODEGUERO", "Bodeguero"
    SUBENCARGADO_BODEGA = "SUBENCARGADO_BODEGA", "Subencargado de Bodega"
    ENCARGADO_BODEGA = "ENCARGADO_BODEGA", "Encargado de Bodega"
    MECANICO = "MECANICO", "Mecánico"
    SECRETARIA = "SECRETARIA", "Secretaria"

    @classmethod
    def normalizar(cls, valor):
        """Convierte valores históricos (ej. ``Bodeguero``) en un cargo válido.

        Retorna ``None`` cuando el texto no corresponde a un cargo conocido,
        de modo que un dato legado no otorga jerarquía automáticamente.
        """
        if not valor:
            return None
        texto = str(valor).strip().upper().replace("-", "_").replace(" ", "_")
        alias = {
            "BODEGUERO": cls.BODEGUERO,
            "SUBENCARGADO": cls.SUBENCARGADO_BODEGA,
            "SUBENCARGADO_BODEGA": cls.SUBENCARGADO_BODEGA,
            "SUBENCARGADO_DE_BODEGA": cls.SUBENCARGADO_BODEGA,
            "ENCARGADO": cls.ENCARGADO_BODEGA,
            "ENCARGADO_BODEGA": cls.ENCARGADO_BODEGA,
            "ENCARGADO_DE_BODEGA": cls.ENCARGADO_BODEGA,
            "MECANICO": cls.MECANICO,
            "MECANICA": cls.MECANICO,
            "MECANICO_TALLER": cls.MECANICO,
            "SECRETARIA": cls.SECRETARIA,
            "SECRETARIO": cls.SECRETARIA,
        }
        return alias.get(texto)


CARGOS_JERARQUICOS = (
    Cargo.SUBENCARGADO_BODEGA,
    Cargo.ENCARGADO_BODEGA,
)
